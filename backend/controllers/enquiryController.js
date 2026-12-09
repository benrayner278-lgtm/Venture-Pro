const prisma = require('../lib/prisma');
const { textField, sendError } = require('../lib/inputs');
const { verify } = require('../lib/turnstile');
const { sendEmail } = require('../lib/email');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const page = (title, body) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head><body style="font-family:sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem"><h1>${title}</h1><p>${body}</p></body></html>`;

// A visitor's message from a published site. The reply is a page, because the form posts without JavaScript.
const createEnquiry = async (req, res) => {
  try {
    const slug = String(req.params.slug || '').toLowerCase();
    const site = await prisma.site.findUnique({ where: { slug }, include: { user: { select: { email: true, name: true } } } });
    if (!site) return res.status(404).type('html').send(page('Not found', 'This website could not be found.'));
    if (textField(req.body?.company, 'Company', 80)) return res.status(200).type('html').send(page('Thank you', 'Your message has been sent.'));
    const name = textField(req.body?.name, 'Name', 80, { required: true });
    const email = textField(req.body?.email, 'Email', 120, { required: true });
    const message = textField(req.body?.message, 'Message', 2000, { required: true });
    if (!EMAIL.test(email)) return res.status(400).type('html').send(page('Check the form', 'Enter a valid email address.'));
    const human = await verify(req.body?.['cf-turnstile-response'], req.ip);
    if (!human) return res.status(400).type('html').send(page('Check the form', 'Please confirm you are a person and try again.'));
    await prisma.enquiry.create({ data: { siteId: site.id, name, email, message } });
    const owner = site.user?.email;
    if (owner) {
      sendEmail({
        to: owner,
        subject: `New message from ${site.title || site.slug}`,
        text: `${name} (${email}) wrote:\n\n${message}`,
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
    const rows = sites.length
      ? await prisma.enquiry.findMany({
          where: { siteId: { in: sites.map((site) => site.id) } },
          orderBy: { createdAt: 'desc' },
          take: 100,
        })
      : [];
    const titles = Object.fromEntries(sites.map((site) => [site.id, site.title || site.slug]));
    res.json({
      enquiries: rows.map((row) => ({
        id: row.id,
        site: titles[row.siteId] || '',
        name: row.name,
        email: row.email,
        message: row.message,
        createdAt: row.createdAt,
      })),
    });
  } catch (error) {
    sendError(res, error, 'Could not load messages');
  }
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
    where: { showInGallery: true, status: 'live' },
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
  if (!site || site.userId !== req.userId) return res.status(404).json({ error: 'Site not found' });
  if (typeof req.body?.show !== 'boolean') return res.status(400).json({ error: 'Choose whether to show the site' });
  await prisma.site.update({ where: { id: site.id }, data: { showInGallery: req.body.show } });
  res.json({ showInGallery: req.body.show });
};

module.exports = { createEnquiry, listEnquiries, ownerSummary, publicGallery, setGallery };
