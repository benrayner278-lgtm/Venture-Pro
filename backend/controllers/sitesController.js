const crypto = require('crypto');
const prisma = require('../lib/prisma');
const { renderSite, designKey, renderEditablePreview } = require('../lib/siteRenderer');
const { renderPage } = require('../lib/pageRenderer');
const { cleanStock } = require('../lib/stockPhotos');
const { sanitizeBody, sanitizeCss, withExportPolicy } = require('../lib/pageSanitizer');
const { PRESET_IDS } = require('../lib/designPresets');
const { cleanStyle } = require('../lib/styleOptions');
const { SECTION_TYPES } = require('../lib/websiteEdits');
const { cleanLogo } = require('../lib/logoSpec');
const { widgetHtml } = require('../lib/turnstile');
const { PLANS, accessPlanKey, showsBadge } = require('../lib/plans');
const { API_ORIGIN, publicBookingView, publicBookingOffers } = require('./bookingController');
const { formOf, shopSections, publicClassOffers } = require('./shopController');
const { renderShopPage } = require('../lib/shopPage');
const { normaliseDomain, newToken, checkDomain, domainSetup, registerHostname } = require('../lib/customDomain');

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const RESERVED_SLUGS = new Set([
  'www', 'api', 'app', 'admin', 'mail', 'support', 'help', 'blog', 'static', 'cdn', 'ftp',
  'dashboard', 'login', 'signup', 'billing', 'status', 'docs', 'account', 'settings',
]);
// Up to 8 page photos and 8 portfolio photos, at up to 400 KB each, plus the text. Stays under the 12 MB request limit.
const MAX_CONTENT_BYTES = 10 * 1024 * 1024;
const MAX_DESIGN_TRIES = 25;
const MAX_PHOTOS = 8;
// Photos are stored inside the site content as small JPEGs. The frontend resizes them to fit.
const PHOTO_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/;
// Page images are keyed img1, img2 and so on, and each is a small JPEG.
const IMAGE_KEY = /^img[1-9][0-9]?$/;
const cleanImages = (images) =>
  Object.fromEntries(
    Object.entries(images && typeof images === 'object' ? images : {})
      .filter(([key, value]) => IMAGE_KEY.test(key) && PHOTO_PATTERN.test(value))
      .slice(0, MAX_PHOTOS),
  );

const randomSeed = () => crypto.randomInt(1, 2147483647);

const slugProblem = (slug) => {
  if (!SLUG_PATTERN.test(slug)) return 'Use 3 to 40 letters, numbers or hyphens, starting and ending with a letter or number.';
  if (RESERVED_SLUGS.has(slug)) return 'That address is reserved. Please choose another.';
  return null;
};

// Keeps only the owner's contact details and portfolio fields, with length limits and valid photos.
// The portfolio maker is left out when the plan does not include it.
const textOf = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const cleanContent = (content, allowPortfolio = true) => {
  if (!content || typeof content !== 'object' || Array.isArray(content)) return null;
  const brandIn = content.brand && typeof content.brand === 'object' && !Array.isArray(content.brand) ? content.brand : null;
  if (!brandIn) return null;
  const next = {
    brand: {
      name: textOf(brandIn.name, 120),
      tagline: textOf(brandIn.tagline, 200),
      ...(brandIn.logo ? { logo: cleanLogo(brandIn.logo) } : {}),
    },
  };
  if (Array.isArray(content.nav)) next.nav = content.nav.filter((item) => typeof item === 'string').slice(0, 12).map((item) => item.slice(0, 40));
  if (content.footer && typeof content.footer === 'object' && !Array.isArray(content.footer)) {
    next.footer = { note: textOf(content.footer.note, 300) };
  }
  if (content.design && typeof content.design === 'object') next.design = content.design;
  if (content.palette && typeof content.palette === 'object') next.palette = content.palette;
  if (content.fonts && typeof content.fonts === 'object') next.fonts = content.fonts;
  if (content.style) next.style = cleanStyle(content.style);
  if (Array.isArray(content.sections)) {
    next.sections = content.sections.filter((section) => section && SECTION_TYPES.includes(section.type));
  }
  if (content.format === 'page') {
    next.format = 'page';
    next.body = sanitizeBody(content.body);
    next.css = sanitizeCss(content.css);
    next.images = cleanImages(content.images);
    next.stock = cleanStock(content.stock);
  }
  if (content.contact && typeof content.contact === 'object' && !Array.isArray(content.contact)) {
    next.contact = {
      phone: textOf(content.contact.phone, 40),
      email: textOf(content.contact.email, 120),
      address: textOf(content.contact.address, 300),
      hours: textOf(content.contact.hours, 200),
    };
  }
  if (allowPortfolio && content.portfolio && typeof content.portfolio === 'object' && !Array.isArray(content.portfolio)) {
    const items = Array.isArray(content.portfolio.items) ? content.portfolio.items.slice(0, MAX_PHOTOS) : [];
    next.portfolio = {
      title: textOf(content.portfolio.title, 80) || 'Our work',
      items: items.filter((item) => item && typeof item === 'object').map((item) => ({
        title: textOf(item.title, 80),
        description: textOf(item.description, 400),
        tag: textOf(item.tag, 40) || 'Project',
        ...(PHOTO_PATTERN.test(item.image || '') ? { image: item.image } : {}),
      })),
    };
  }
  return next;
};

const validContent = (content) =>
  content && typeof content === 'object' && content.brand && JSON.stringify(content).length <= MAX_CONTENT_BYTES &&
  (content.format === 'page' ? typeof content.body === 'string' && content.body.length > 0 : Array.isArray(content.sections) && content.sections.length > 0);

// Renders the full site: complete pages from the page format, and section sites from the section renderer.
// With booking on, "#book" links (in the AI's copy and the section renderer) point at the /book page.
const toBookingLinks = (html) => html.replace(/href="#book"/g, 'href="/book"');

// With the shop on, any link to a shop-like section ("#shop", "#checkout", "#basket", "#book" and so on) goes to the /shop page.
// /shop also holds bookings, so a booking link goes there too when the booking form is off.
const SHOP_ANCHOR = /href="#(shop|checkout|basket|cart|buy|products|store|book)[^"]*"/gi;
const toShopLinks = (html) => html.replace(SHOP_ANCHOR, 'href="/shop"');

const withShopLinks = (extras, html) => (extras?.shop ? toShopLinks(html) : html);

const renderContent = (content, themeId, shuffle, extras) => {
  const html = content.format === 'page'
    ? renderPage({
        brand: content.brand,
        palette: content.palette,
        fonts: content.fonts,
        body: withShopLinks(extras, extras?.booking ? toBookingLinks(content.body) : content.body),
        css: content.css,
        images: content.images,
        stock: content.stock,
        contact: content.contact,
      })
    : withShopLinks(extras, extras?.booking ? toBookingLinks(renderSite(content, themeId, shuffle, extras)) : renderSite(content, themeId, shuffle, extras));
  if (content.format !== 'page') return html;
  const ref = typeof extras?.referralCode === 'string' && /^[a-f0-9]{8}$/.test(extras.referralCode) ? `?ref=${extras.referralCode}` : '';
  const badge = extras?.madeWith ? `<p style="text-align:center;font-size:12px;opacity:.8">Made with <a href="https://www.venture-pro.io/signup${ref}" rel="noopener">Venture-Pro</a></p>` : '';
  const form = extras?.enquiryAction
    ? `<section style="max-width:520px;margin:2rem auto;padding:0 1rem"><h2>Send a message</h2><form method="post" action="${String(extras.enquiryAction).replace(/"/g, '&quot;')}"><label>Name<input name="name" required maxlength="80"></label><label>Email<input name="email" type="email" required maxlength="120"></label><label>Message<textarea name="message" required maxlength="2000"></textarea></label><label style="position:absolute;left:-9999px">Company<input name="company" tabindex="-1" autocomplete="off"></label>${widgetHtml()}<button type="submit">Send message</button></form></section>`
    : '';
  return html.includes('</body>') ? html.replace('</body>', `${form}${badge}</body>`) : `${html}${form}${badge}`;
};

// Free accounts only get the teaser. Downloads and the full preview need a paid plan.
const isPaidUser = async (userId) => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { plan: true, subscriptionStatus: true, badgeRemoved: true } });
  return PLANS[accessPlanKey(user)].price > 0;
};

// Finds a seed whose design no other live site uses. Sites that look the same are not allowed.
const uniqueDesign = async ({ content, themeId, seed, excludeId }) => {
  let current = seed;
  for (let attempt = 0; attempt < MAX_DESIGN_TRIES; attempt++) {
    const key = designKey(content, themeId, current);
    const taken = await prisma.site.findFirst({
      where: {
        ...(excludeId ? { id: { not: excludeId } } : {}),
        content: { path: ['design', 'key'], equals: key },
      },
      select: { id: true },
    });
    if (!taken) return { shuffle: current, key };
    current = randomSeed();
  }
  throw new Error('Could not find a unique design for this site');
};

const withDesignKey = (content, key) => ({ ...content, design: { ...(content.design || {}), key } });

const checkSlug = async (req, res) => {
  const slug = String(req.query.slug || '').toLowerCase();
  const problem = slugProblem(slug);
  if (problem) return res.json({ available: false, reason: problem });
  const existing = await prisma.site.findUnique({ where: { slug } });
  res.json({ available: !existing, reason: existing ? 'That address is already taken.' : null });
};

const previewSite = async (req, res) => {
  const { themeId, shuffle, editable } = req.body;
  const content = cleanContent(req.body.content);
  if (!validContent(content)) return res.status(400).json({ error: 'Invalid site content' });
  const preset = PRESET_IDS.includes(themeId) ? themeId : 'midnight';
  const owner = await prisma.user.findUnique({ where: { id: req.userId }, select: { plan: true, subscriptionStatus: true, referralCode: true, badgeRemoved: true } });
  const extras = { madeWith: showsBadge(owner), referralCode: owner?.referralCode || '' };
  // The builder asks for the editable preview. Published sites never use it.
  if (editable && content.format !== 'page') return res.json(renderEditablePreview(content, preset, shuffle, extras));
  res.json({ html: renderContent(content, preset, shuffle, extras), teaser: false });
};

// The plain HTML file, for paid plans only.
const downloadSite = async (req, res) => {
  if (!(await isPaidUser(req.userId))) return res.status(403).json({ error: 'Downloading the HTML needs a paid plan.' });
  const { themeId, shuffle } = req.body;
  const content = cleanContent(req.body.content);
  if (!validContent(content)) return res.status(400).json({ error: 'Invalid site content' });
  const preset = PRESET_IDS.includes(themeId) ? themeId : 'midnight';
  res.json({ html: withExportPolicy(renderContent(content, preset, shuffle)) });
};

const createSite = async (req, res) => {
  try {
    const { slug: rawSlug, themeId, shuffle } = req.body;
    const slug = String(rawSlug || '').toLowerCase();
    const problem = slugProblem(slug);
    if (problem) return res.status(400).json({ error: problem });

    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: 'User not found' });
    const content = cleanContent(req.body.content, PLANS[accessPlanKey(user)].portfolio);
    if (!validContent(content)) return res.status(400).json({ error: 'Invalid site content' });

    const plan = PLANS[accessPlanKey(user)];
    const limit = plan.sites;
    const count = await prisma.site.count({ where: { userId: user.id } });
    if (count >= limit) {
      return res.status(403).json({
        error: limit === 0 ? 'Publishing sites needs a paid plan.' : `Your plan includes ${limit} live site${limit === 1 ? '' : 's'}. Remove one to publish another.`,
      });
    }

    const preset = PRESET_IDS.includes(themeId) ? themeId : 'midnight';
    const { shuffle: finalShuffle, key } = await uniqueDesign({
      content,
      themeId: preset,
      seed: Number.isInteger(shuffle) ? shuffle : randomSeed(),
      excludeId: null,
    });

    const site = await prisma.site.create({
      data: {
        userId: user.id,
        slug,
        title: content.brand.name || slug,
        content: withDesignKey(content, key),
        themeId: preset,
        shuffle: finalShuffle,
        buildId: typeof req.body.buildId === 'string' && req.body.buildId ? req.body.buildId.slice(0, 36) : null,
      },
    });
    res.status(201).json({ site: { ...site, url: `https://${site.slug}.venture-pro.io` } });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'That address is already taken.' });
    console.error('Create site error:', error);
    res.status(500).json({ error: 'Could not publish the site' });
  }
};

// One of the owner's sites, with its content. The website builder reads it to show changes made in Chat.
const getSite = async (req, res) => {
  const site = await findOwnedSite(req, res);
  if (!site) return;
  res.json({ site: { id: site.id, slug: site.slug, title: site.title, buildId: site.buildId, content: site.content, themeId: site.themeId, shuffle: site.shuffle } });
};

const listSites = async (req, res) => {
  const sites = await prisma.site.findMany({
    where: { userId: req.userId },
    orderBy: { updatedAt: 'desc' },
    select: { id: true, slug: true, title: true, themeId: true, shuffle: true, buildId: true, updatedAt: true, showInGallery: true, customDomain: true, customDomainToken: true, customDomainVerifiedAt: true },
  });
  res.json({ sites: sites.map((site) => ({ ...site, customDomainToken: undefined, url: `https://${site.slug}.venture-pro.io`, domain: domainSetup(site) })) });
};

const findOwnedSite = async (req, res) => {
  const site = await prisma.site.findUnique({ where: { id: req.params.siteId } });
  if (!site || site.userId !== req.userId) {
    res.status(404).json({ error: 'Site not found' });
    return null;
  }
  return site;
};

// Saves new content to a site the user owns: cleans it, checks the plan limits, and keeps the design unique.
// Used by the site editor and by the assistant when the owner approves a change.
const saveSiteContent = async (site, rawContent, { themeId, shuffle, buildId } = {}) => {
  const owner = await prisma.user.findUnique({ where: { id: site.userId } });
  const content = cleanContent(rawContent, PLANS[accessPlanKey(owner)].portfolio);
  if (!validContent(content)) return { error: 'Invalid site content', status: 400 };

  const preset = PRESET_IDS.includes(themeId) ? themeId : site.themeId;
  const { shuffle: finalShuffle, key } = await uniqueDesign({
    content,
    themeId: preset,
    seed: Number.isInteger(shuffle) ? shuffle : site.shuffle,
    excludeId: site.id,
  });

  const updated = await prisma.site.update({
    where: { id: site.id },
    data: {
      content: withDesignKey(content, key),
      title: content.brand.name || site.title,
      themeId: preset,
      shuffle: finalShuffle,
      ...(typeof buildId === 'string' && buildId ? { buildId: buildId.slice(0, 36) } : {}),
    },
  });
  return { site: updated };
};

const updateSite = async (req, res) => {
  try {
    const site = await findOwnedSite(req, res);
    if (!site) return;
    const result = await saveSiteContent(site, req.body.content, { themeId: req.body.themeId, shuffle: req.body.shuffle, buildId: req.body.buildId });
    if (result.error) return res.status(result.status).json({ error: result.error });
    const updated = result.site;
    res.json({ site: { ...updated, url: `https://${updated.slug}.venture-pro.io` } });
  } catch (error) {
    console.error('Update site error:', error);
    res.status(500).json({ error: 'Could not update the site' });
  }
};

const deleteSite = async (req, res) => {
  const site = await findOwnedSite(req, res);
  if (!site) return;
  await prisma.site.delete({ where: { id: site.id } });
  res.json({ message: 'Site removed' });
};

// Your own domain needs a paid plan, the same as publishing a site.
const domainAllowed = async (site) => {
  const owner = await prisma.user.findUnique({ where: { id: site.userId }, select: { plan: true, subscriptionStatus: true, badgeRemoved: true } });
  return PLANS[accessPlanKey(owner)].price > 0;
};

const domainResponse = (site, check) => ({ domain: domainSetup(site), ...(check ? { check } : {}) });

// Saves the owner's domain. Changing it asks for a new verification token and clears the old verification.
const setCustomDomain = async (req, res) => {
  try {
    const site = await findOwnedSite(req, res);
    if (!site) return;
    if (!(await domainAllowed(site))) return res.status(403).json({ error: 'Your own domain needs a paid plan.' });
    const owner = await prisma.user.findUnique({ where: { id: req.userId }, select: { emailVerified: true } });
    const { verifiedOrError } = require('../lib/accountColumns');
    const unverified = verifiedOrError(owner);
    if (unverified) return res.status(403).json({ error: unverified });
    const { domain, error } = normaliseDomain(req.body.domain);
    if (error) return res.status(400).json({ error });
    const taken = await prisma.site.findFirst({ where: { customDomain: domain, NOT: { id: site.id } } });
    if (taken?.customDomainVerifiedAt) return res.status(409).json({ error: 'That domain is already used by another site.' });
    if (taken) {
      await prisma.site.update({
        where: { id: taken.id },
        data: { customDomain: null, customDomainToken: null, customDomainVerifiedAt: null },
      });
    }
    const changed = domain !== site.customDomain;
    const updated = await prisma.site.update({
      where: { id: site.id },
      data: {
        customDomain: domain,
        customDomainToken: changed || !site.customDomainToken ? newToken() : site.customDomainToken,
        customDomainVerifiedAt: changed ? null : site.customDomainVerifiedAt,
      },
    });
    res.json(domainResponse(updated));
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'That domain is already used by another site.' });
    console.error('Set domain error:', error);
    res.status(500).json({ error: 'Could not save the domain' });
  }
};

// Runs the DNS checks. The domain goes live only once both the TXT record and the pointing record are in place.
const checkCustomDomain = async (req, res) => {
  try {
    const site = await findOwnedSite(req, res);
    if (!site) return;
    if (!site.customDomain) return res.status(400).json({ error: 'Add a domain first.' });
    const check = await checkDomain({ domain: site.customDomain, token: site.customDomainToken });
    const ready = check.verified && check.pointing;
    let updated = site;
    if (ready && !site.customDomainVerifiedAt) {
      try {
        await registerHostname(site.customDomain);
      } catch (error) {
        console.error('Custom domain registration error:', error.message);
        return res.status(502).json({ ...domainResponse(site, { verified: check.verified, pointing: check.pointing, targetAddresses: check.targetAddresses }), error: 'Your DNS is right, but we could not connect the domain yet. Try again in a few minutes.' });
      }
      updated = await prisma.site.update({ where: { id: site.id }, data: { customDomainVerifiedAt: new Date() } });
    }
    res.json(domainResponse(updated, { verified: check.verified, pointing: check.pointing, targetAddresses: check.targetAddresses }));
  } catch (error) {
    console.error('Check domain error:', error);
    res.status(500).json({ error: 'Could not check the domain' });
  }
};

const removeCustomDomain = async (req, res) => {
  const site = await findOwnedSite(req, res);
  if (!site) return;
  await prisma.site.update({
    where: { id: site.id },
    data: { customDomain: null, customDomainToken: null, customDomainVerifiedAt: null },
  });
  res.json({ domain: null });
};

// Forms may only post to the booking API. Scripts stay blocked.
const publicHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; script-src https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; base-uri 'none'; form-action ${API_ORIGIN}; frame-ancestors 'none'`,
  'X-Content-Type-Options': 'nosniff',
  'Cache-Control': 'public, max-age=60',
};

// Shop pages need to send the visitor to Stripe, so the form may post to the API and then redirect to Stripe Checkout.
// The shop page also runs a small script for the basket, so it allows inline scripts. Other pages keep the strict policy.
const shopHeaders = {
  ...publicHeaders,
  'Content-Security-Policy': publicHeaders['Content-Security-Policy']
    .replace(`form-action ${API_ORIGIN}`, `form-action ${API_ORIGIN} https://checkout.stripe.com`)
    .replace("default-src 'none';", "default-src 'none'; script-src 'unsafe-inline';"),
};

const sendPublicSite = async (res, site) => {
  const owner = await prisma.user.findUnique({ where: { id: site.userId }, select: { plan: true, subscriptionStatus: true, referralCode: true, badgeRemoved: true } });
  const booking = await publicBookingView(site, owner);
  const shop = shopSections(site, owner).available;
  const madeWith = showsBadge(owner);
  let html = renderContent(site.content, site.themeId, site.shuffle, {
    booking,
    shop,
    madeWith,
    referralCode: owner?.referralCode || '',
    enquiryAction: `${API_ORIGIN}/api/public/sites/${site.slug}/enquiry`,
  });
  // A small link to the shop, added at the bottom of the page, only when the owner has items to sell.
  if (shop && html.includes('</body>')) {
    html = html.replace('</body>', '<p style="text-align:center;padding:12px 0"><a href="shop" style="color:inherit">Shop</a></p></body>');
  }
  res.set(publicHeaders).send(html);
};

// The shop page at /shop, which also serves /book. One page for products, bookings and enquiries.
// It only opens when the owner has something to show (items, bookings, or enquiry details) and the plan includes the shop.
const sendShopPage = async (res, site, back) => {
  const owner = await prisma.user.findUnique({ where: { id: site.userId }, select: { plan: true, subscriptionStatus: true, referralCode: true, badgeRemoved: true } });
  const sections = shopSections(site, owner);
  if (!sections.available) return notFoundPage(res);
  // Weekly services and classes from the booking page, plus dated classes from the shop schedule. One picker shows both.
  const weekly = sections.bookingOn ? await publicBookingOffers(site, owner) : null;
  const dated = sections.bookingOn ? await publicClassOffers(site) : [];
  const bookings = dated.length === 0
    ? weekly
    : {
        kind: weekly?.kind || 'sessions',
        heading: weekly?.heading || 'Book a place',
        timezone: site.bookingSettings?.timezone || 'Europe/London',
        offers: [...(weekly?.offers || []), ...dated],
      };
  res.set(shopHeaders).send(
    renderShopPage({
      content: site.content,
      items: sections.products,
      slug: site.slug,
      back,
      apiOrigin: API_ORIGIN,
      form: formOf(site),
      bookings,
      contact: sections.contact,
      madeWith: showsBadge(owner),
      referralCode: owner?.referralCode || '',
    })
  );
};

const publicShopPage = async (req, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const site = SLUG_PATTERN.test(slug) ? await prisma.site.findUnique({ where: { slug } }) : null;
  if (!site) return notFoundPage(res);
  return sendShopPage(res, site, `https://${site.slug}.venture-pro.io`);
};

const publicShopPageByDomain = async (req, res) => {
  const host = String(req.params.host || '').toLowerCase();
  const site = await prisma.site.findUnique({ where: { customDomain: host } });
  if (!site || !site.customDomainVerifiedAt) return notFoundPage(res);
  return sendShopPage(res, site, `https://${host}`);
};

// The booking page at /book. Booking now lives on the single shop page, so /book shows that page.
const sendBookingPage = (res, site, back) => sendShopPage(res, site, back);

const notFoundPage = (res) => res.status(404).type('html').send('<!doctype html><title>Not found</title><p>This site does not exist.</p>');

const publicSite = async (req, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const site = SLUG_PATTERN.test(slug) ? await prisma.site.findUnique({ where: { slug } }) : null;
  if (!site) return notFoundPage(res);
  return sendPublicSite(res, site);
};

// Serves a site on the owner's own domain. Only verified domains are served.
const publicSiteByDomain = async (req, res) => {
  const host = String(req.params.host || '').toLowerCase();
  const site = await prisma.site.findUnique({ where: { customDomain: host } });
  if (!site || !site.customDomainVerifiedAt) return notFoundPage(res);
  return sendPublicSite(res, site);
};

const publicBookingPage = async (req, res) => {
  const slug = String(req.params.slug || '').toLowerCase();
  const site = SLUG_PATTERN.test(slug) ? await prisma.site.findUnique({ where: { slug } }) : null;
  if (!site) return notFoundPage(res);
  return sendBookingPage(res, site, `https://${site.slug}.venture-pro.io`);
};

const publicBookingPageByDomain = async (req, res) => {
  const host = String(req.params.host || '').toLowerCase();
  const site = await prisma.site.findUnique({ where: { customDomain: host } });
  if (!site || !site.customDomainVerifiedAt) return notFoundPage(res);
  return sendBookingPage(res, site, `https://${host}`);
};

// Puts a logo from the logo builder on one of the user's sites. Only the logo changes; the design and content stay as they are.
const setSiteLogo = async (req, res) => {
  try {
    const site = await findOwnedSite(req, res);
    if (!site) return;
    if (!req.body?.logo || typeof req.body.logo !== 'object') return res.status(400).json({ error: 'Send a logo to put on the site' });
    const logo = cleanLogo(req.body.logo);
    if (!logo.name) return res.status(400).json({ error: 'The logo needs the business name' });
    const content = site.content && typeof site.content === 'object' ? site.content : {};
    await prisma.site.update({ where: { id: site.id }, data: { content: { ...content, brand: { ...(content.brand || {}), logo } } } });
    // Custom page layouts have no header logo, but the logo still becomes the browser tab icon.
    res.json({ ok: true, headerLogo: content.format !== 'page' });
  } catch (error) {
    console.error('Set site logo error:', error);
    res.status(500).json({ error: 'Could not save the logo. Please try again.' });
  }
};

module.exports = { getSite, saveSiteContent, setSiteLogo, publicBookingPage, publicBookingPageByDomain, publicShopPage, publicShopPageByDomain, checkSlug, previewSite, downloadSite, createSite, listSites, updateSite, deleteSite, setCustomDomain, checkCustomDomain, removeCustomDomain, publicSite, publicSiteByDomain, randomSeed, renderContent, cleanContent };
