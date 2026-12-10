const prisma = require('../lib/prisma');
const { textField, sendError } = require('../lib/inputs');
const { verify } = require('../lib/turnstile');
const { sendEmail } = require('../lib/email');
const { cleanEmail } = require('../lib/accountFields');
const { isAdmin } = require('./analyticsController');

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1>${title}</h1><p>${body}</p></body></html>`;

const PAGE_SIZE = 50;

const encodeCursor = (row) => Buffer.from(`${row.createdAt.toISOString()}|${row.id}`).toString('base64url');

const decodeCursor = (value) => {
  if (typeof value !== 'string' || !value) return null;
  const text = Buffer.from(value, 'base64url').toString('utf8');
  const split = text.lastIndexOf('|');
  if (split < 0) return null;
  const createdAt = new Date(text.slice(0, split));
  const id = text.slice(split + 1);
  if (Number.isNaN(createdAt.getTime()) || !id) return null;
  return { createdAt, id };
};

// A link or an obvious advert in a title keeps the site out of the gallery.
const abusiveTitle = (title) => /https?:|www\.|<\s*a\b|[<>]|bit\.ly|t\.me|\.com\b|\.io\b/i.test(String(title || ''));

// A visitor's message from a published site. The reply is a page, because the form posts without JavaScript.
const createEnquiry = async (req, res) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const site = await prisma.site.findUnique({ where: { slug }, include: { user: { select: { email: true, name: true } } } });
    if (!site) return res.status(404).type('html').send(page('Not found', 'This website could not be found.'));
    if (textField(req.body?.company, 'Company', 80)) return res.status(200).type('html').send(page('Thank you', 'Your message has been sent.'));
    const name = textField(String(req.body?.name || '').replace(/[\r\n]+/g, ' '), 'Name', 80, { required: true });
    if (/[<>]/.test(name)) return res.status(400).type('html').send(page('Check the form', 'Enter your name without < or >.'));
    const emailResult = cleanEmail(req.body?.email);
    if (emailResult.error) return res.status(400).type('html').send(page('Check the form', 'Enter a valid email address.'));
    const email = emailResult.email;
    const message = textField(req.body?.message, 'Message', 2000, { required: true });
    const human = await verify(req.body?.['cf-turnstile-response'], req.ip);
    if (!human) return res.status(400).type('html').send(page('Check the form', 'Please confirm you are a person and try again.'));
    const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recent = await prisma.enquiry.count({ where: { siteId: site.id, createdAt: { gte: hourAgo } } });
    if (recent >= 20) return res.status(429).type('html').send(page('Too many messages', 'This site has had too many messages in the last hour. Please try again later.'));
    const fiveAgo = new Date(Date.now() - 5 * 60 * 1000);
    const emailedRecently = await prisma.enquiry.count({ where: { siteId: site.id, createdAt: { gte: fiveAgo } } });
    await prisma.enquiry.create({ data: { siteId: site.id, name, email, message } });
    const owner = site.user?.email;
    if (owner && emailedRecently === 0) {
      sendEmail({
        to: owner,
        replyTo: email,
        subject: `New message from ${site.title || site.slug}`,
        text: `${name} (${email}) wrote:\n\n${message}\n\nLater messages are saved on your Enquiries page.`,
      }).catch((error) => console.error('Enquiry email error:', error.message));
    }
    res.type('html').send(page('Thank you', 'Your message has been sent. You can close this page.'));
  } catch (error) {
    if (error && error.expose) return res.status(400).type('html').send(page('Check the form', error.message));
    console.error('Enquiry error:', error);
    res.status(500).type('html').send(page('Something went wrong', 'The message could not be sent. Please try again.'));
  }
};

const listEnquiries = async (req, res) => {
  try {
    const sites = await prisma.site.findMany({ where: { userId: req.userId }, select: { id: true, title: true, slug: true } });
    const cursor = decodeCursor(req.query.cursor);
    const rows = sites.length
      ? await prisma.enquiry.findMany({
          where: {
            siteId: { in: sites.map((site) => site.id) },
            ...(cursor ? { OR: [{ createdAt: { lt: cursor.createdAt } }, { createdAt: cursor.createdAt, id: { lt: cursor.id } }] } : {}),
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: PAGE_SIZE + 1,
        })
      : [];
    const pageRows = rows.slice(0, PAGE_SIZE);
    const titles = Object.fromEntries(sites.map((site) => [site.id, site.title || site.slug]));
    res.json({
      enquiries: pageRows.map((row) => ({
        id: row.id,
        site: titles[row.siteId] || '',
        name: row.name,
        email: row.email,
        message: row.message,
        read: Boolean(row.read),
        createdAt: row.createdAt,
      })),
      nextCursor: rows.length > PAGE_SIZE ? encodeCursor(pageRows[pageRows.length - 1]) : null,
    });
  } catch (error) {
    sendError(res, error, 'Could not load messages');
  }
};

const ownedEnquiry = async (userId, id) => {
  const row = await prisma.enquiry.findUnique({ where: { id }, include: { site: { select: { userId: true } } } });
  if (!row || row.site.userId !== userId) return null;
  return row;
};

const markEnquiryRead = async (req, res) => {
  const row = await ownedEnquiry(req.userId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Message not found' });
  await prisma.enquiry.update({ where: { id: row.id }, data: { read: true } });
  res.json({ read: true });
};

const deleteEnquiry = async (req, res) => {
  const row = await ownedEnquiry(req.userId, req.params.id);
  if (!row) return res.status(404).json({ error: 'Message not found' });
  await prisma.enquiry.delete({ where: { id: row.id } });
  res.json({ deleted: true });
};

// Visits are counted by day. The visitor hash is not returned.
const ownerSummary = async (req, res) => {
  try {
    const sites = await prisma.site.findMany({ where: { userId: req.userId }, select: { id: true, slug: true, customDomain: true } });
    const addresses = sites.flatMap((site) => [site.slug, site.customDomain].filter(Boolean));
    const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const visits = addresses.length
      ? await prisma.visit.findMany({
          where: { kind: 'site', site: { in: addresses }, createdAt: { gte: since } },
          select: { createdAt: true },
        })
      : [];
    const counts = new Map();
    for (const visit of visits) {
      const day = visit.createdAt.toISOString().slice(0, 10);
      counts.set(day, (counts.get(day) || 0) + 1);
    }
    const days = [];
    for (let i = 29; i >= 0; i -= 1) {
      const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
      days.push({ day, visits: counts.get(day) || 0 });
    }
    const ids = sites.map((site) => site.id);
    const [enquiries, bookings] = ids.length
      ? await Promise.all([
          prisma.enquiry.count({ where: { siteId: { in: ids } } }),
          prisma.booking.count({ where: { siteId: { in: ids }, status: { not: 'held' } } }),
        ])
      : [0, 0];
    res.json({ days, enquiries, bookings });
  } catch (error) {
    console.error('Owner summary error:', error);
    res.status(500).json({ error: 'Could not load your site numbers' });
  }
};

const publicGallery = async (req, res) => {
  const sites = await prisma.site.findMany({
    where: { showInGallery: true, galleryApproved: true, status: 'live' },
    orderBy: { updatedAt: 'desc' },
    take: 12,
    select: { title: true, slug: true },
  });
  res.json({
    sites: sites.map((site) => ({ title: site.title, url: `https://${site.slug}.venture-pro.io` })),
  });
};

const setGallery = async (req, res) => {
  const site = await prisma.site.findUnique({ where: { id: req.params.siteId } });
  const admin = await isAdmin(req.userId);
  if (!site || (site.userId !== req.userId && !admin)) return res.status(404).json({ error: 'Site not found' });
  if (req.body?.show === true && abusiveTitle(site.title)) {
    return res.status(400).json({ error: 'The site title looks like a link or an advert, so it cannot be listed' });
  }
  const data = {};
  if (typeof req.body?.show === 'boolean' && site.userId === req.userId) data.showInGallery = req.body.show;
  if (admin && typeof req.body?.approve === 'boolean') data.galleryApproved = req.body.approve;
  if (!Object.keys(data).length) return res.status(400).json({ error: 'Choose whether to show the site' });
  const saved = await prisma.site.update({ where: { id: site.id }, data });
  res.json({ showInGallery: saved.showInGallery, galleryApproved: saved.galleryApproved });
};

module.exports = { createEnquiry, listEnquiries, markEnquiryRead, deleteEnquiry, ownerSummary, publicGallery, setGallery, abusiveTitle };
