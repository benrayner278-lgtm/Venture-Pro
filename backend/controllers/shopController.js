// Shop: a site owner sells items, and visitors pay the owner directly through their Stripe Connect account.
// Venture-Pro takes no fee on these payments: the charge is made on the owner's account with no application fee.
// A visitor can put several items in a basket and pays once. The owner gets one email with the order and the answers from the order form.
const prisma = require('../lib/prisma');
const { getStripe } = require('../lib/stripe');
const { PLANS, accessPlanKey } = require('../lib/plans');
const { sendEmail } = require('../lib/email');
const { cleanItems, itemsOf, formatPrice, basketLines } = require('../lib/shop');
const { CREDIT_COST, grantPlanCredits, spendAiCredits, refundAiCredits } = require('../lib/credits');
const crypto = require('crypto');
const { offerFor, holdSlots, bookFreeSlots, confirmPaidBookings, releaseHolds, emailCustomer, SESSION_MINUTES } = require('../lib/bookingCheckout');
const { presetOf } = require('../lib/bookingPresets');
const { ownerMessage } = require('../lib/bookingMessages');
const { formatSlot } = require('../lib/bookingTime');
const { defaultForm, generateShopForm, checkAnswers, cleanForm, withDeliveryField, setDelivery } = require('../lib/shopForm');
const { cleanClasses, classOffers } = require('../lib/classSchedule');
const { runToolLoop } = require('../lib/agentLoop');
const { TOOLS: SETUP_TOOLS, applyTool, summarise } = require('../lib/setupTools');
const { cleanSettings } = require('./bookingController');
const { API_ORIGIN } = require('./bookingController');

// Phone numbers: digits with an optional leading +, spaces, brackets or dashes. 10 to 15 digits.
const { cleanEmail, cleanPhone } = require('../lib/accountFields');

const SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
const FRONTEND_ORIGIN = (process.env.FRONTEND_URL || 'https://venture-pro.io').split(',')[0].trim();

// The shop is included on the same plans as online booking.
const ownerAllowsShop = (user) => PLANS[accessPlanKey(user)].booking;

const page = (title, body) =>
  `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{margin:0;font-family:system-ui,-apple-system,'Segoe UI',Arial,sans-serif;background:#0b0b10;color:#f4f4f5;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}main{max-width:480px;line-height:1.6}a{color:#a3e635}</style></head><body><main>${body}</main></body></html>`;

const escapeHtml = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const ownedSite = async (req, res) => {
  const site = await prisma.site.findUnique({ where: { id: req.params.siteId } });
  if (!site || site.userId !== req.userId) {
    res.status(404).json({ error: 'Site not found' });
    return null;
  }
  return site;
};

// The form a visitor fills in. Shops that have not written one yet get the standard form.
// The dated classes a shop has set up. Empty when none are set.
const scheduleOf = (site) => (Array.isArray(site?.shopSchedule) ? site.shopSchedule : []);

// When bookings or dated classes are on, a date and time come from the booking picker, so those questions are left out here.
const formOf = (site) => {
  let form = Array.isArray(site?.shopForm) && site.shopForm.length ? site.shopForm : defaultForm();
  if (itemsOf(site).length > 0) form = withDeliveryField(form);
  if (!(site?.bookingSettings?.enabled || scheduleOf(site).length > 0)) return form;
  return form.filter((field) => field.type !== 'date' && field.type !== 'time');
};

// What the public shop page shows for this site. Products, bookings and enquiries are separate, and each only appears when set up.
const contactOf = (site) => {
  const contact = site?.shopContact;
  return contact && !cleanEmail(contact.email).error && !cleanPhone(contact.phone).error ? contact : null;
};
const shopSections = (site, user) => {
  const allowed = ownerAllowsShop(user);
  const products = allowed ? itemsOf(site) : [];
  const bookingOn = allowed && (site.bookingSettings?.enabled === true || scheduleOf(site).length > 0);
  const contact = allowed ? contactOf(site) : null;
  // Enquiry details are shown only when there is nothing to buy or book online.
  const enquiry = Boolean(contact) && products.length === 0 && !bookingOn;
  return { products, bookingOn, enquiry, contact: enquiry ? contact : null, available: products.length > 0 || bookingOn || enquiry };
};

// ---- Owner endpoints (signed in) ----

const getShop = async (req, res) => {
  try {
    const site = await ownedSite(req, res);
    if (!site) return;
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    const orders = await prisma.shopOrder.findMany({ where: { siteId: site.id, status: 'paid' }, orderBy: { createdAt: 'desc' }, take: 100 });
    res.json({
      items: itemsOf(site),
      form: formOf(site),
      contact: site.shopContact || null,
      bookingsOn: Boolean(site.bookingSettings?.enabled),
      classes: scheduleOf(site),
      allowed: ownerAllowsShop(user),
      paymentsEnabled: Boolean(user?.paymentsEnabled),
      orders: orders.map((order) => ({
        id: order.id,
        itemName: order.itemName,
        amountPence: order.amountPence,
        customerName: order.customerName,
        customerEmail: order.customerEmail,
        createdAt: order.createdAt,
      })),
    });
  } catch (error) {
    console.error('Get shop error:', error);
    res.status(500).json({ error: 'Could not load the shop' });
  }
};

const updateShop = async (req, res) => {
  try {
    const site = await ownedSite(req, res);
    if (!site) return;
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!ownerAllowsShop(user)) {
      return res.status(403).json({ error: 'The shop is included in Premium and above' });
    }
    const { value, error } = cleanItems(req.body?.items);
    if (error) return res.status(400).json({ error });
    await prisma.site.update({ where: { id: site.id }, data: { shopItems: value } });
    res.json({ items: value });
  } catch (error) {
    console.error('Update shop error:', error);
    res.status(500).json({ error: 'Could not save the shop' });
  }
};

// Saves the enquiry email and phone shown on the shop page. Both are checked, and both are needed.
const updateContact = async (req, res) => {
  try {
    const site = await ownedSite(req, res);
    if (!site) return;
    const emailResult = cleanEmail(req.body?.email);
    const phoneResult = cleanPhone(req.body?.phone);
    if (emailResult.error) return res.status(400).json({ error: 'Enter a valid email address' });
    if (phoneResult.error) return res.status(400).json({ error: phoneResult.error });
    const { email } = emailResult;
    const { phone } = phoneResult;
    await prisma.site.update({ where: { id: site.id }, data: { shopContact: { email, phone } } });
    res.json({ contact: { email, phone } });
  } catch (error) {
    console.error('Update shop contact error:', error);
    res.status(500).json({ error: 'Could not save the contact details' });
  }
};

// Writes the order form for this shop with the AI, from what the shop sells. Saved straight away.
const generateForm = async (req, res) => {
  try {
    const site = await ownedSite(req, res);
    if (!site) return;
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!ownerAllowsShop(user)) {
      return res.status(403).json({ error: 'The shop is included in Premium and above' });
    }
    const description = String(req.body?.description || '').trim().slice(0, 300);
    const items = itemsOf(site);
    const shopName = site.title || site.slug;
    const form = await generateShopForm({ shopName, description, itemNames: items.map((item) => item.name) });
    // generateShopForm already returns a checked form, so it is saved as it is.
    const saved = Array.isArray(form) && form.length ? form : defaultForm();
    await prisma.site.update({ where: { id: site.id }, data: { shopForm: saved } });
    res.json({ form: saved });
  } catch (error) {
    console.error('Generate shop form error:', error);
    res.status(500).json({ error: 'Could not write the order form' });
  }
};

// ---- Shared: record a paid order once ----

const orderSummary = (lines) => lines.map((line) => `${line.qty} × ${line.name}`).join(', ');

const emailOwner = (owner, site, order) => {
  if (!owner?.email) return;
  const lines = Array.isArray(order.items) ? order.items : [];
  const timezone = site.bookingSettings?.timezone || 'Europe/London';
  const answers = order.details && typeof order.details === 'object' ? Object.values(order.details) : [];
  const itemLines = lines.length
    ? lines
        .map((line) => (line.type === 'slot' ? `  1 × ${line.name} · ${formatSlot(new Date(line.startsAt).getTime(), timezone)}` : `  ${line.qty} × ${line.name} (${formatPrice(line.pricePence * line.qty)})`))
        .join('\n')
    : `  ${order.itemName}`;
  const answerLines = answers.map((answer) => `${answer.label}: ${answer.value}`).join('\n');
  sendEmail({
    to: owner.email,
    subject: `New order from ${order.customerName}: ${formatPrice(order.amountPence)}`,
    text: `${order.customerName} placed an order on ${site.title || site.slug}.

Items:
${itemLines}

Total: ${formatPrice(order.amountPence)}

${answerLines || 'No extra details were given.'}

Customer email: ${order.customerEmail || 'not given'}

See your orders in Venture-Pro.
${FRONTEND_ORIGIN}/shop`,
  });
};

// Marks a paid Checkout session as an order. Safe to call more than once for the same session (the webhook and the return page both call it).
// The owner is emailed only by the call that makes the order paid, so a repeat call never sends a second email.
const recordPaidSession = async (session, accountId) => {
  if (session.payment_status !== 'paid' || session.mode !== 'payment') return null;
  const siteId = session.metadata?.siteId;
  const site = siteId ? await prisma.site.findUnique({ where: { id: siteId }, include: { user: true } }) : null;
  // The payment must belong to the owner's own account, so a forged or misrouted event cannot be recorded against another site.
  if (!site || !site.user?.stripeAccountId || site.user.stripeAccountId !== accountId) return null;

  const paidAt = {
    status: 'paid',
    paymentIntent: String(session.payment_intent || '').slice(0, 120) || undefined,
    customerName: String(session.customer_details?.name || '').slice(0, 100) || undefined,
    customerEmail: String(session.customer_details?.email || '').slice(0, 254) || undefined,
  };
  // The order is found by its ID from the payment, or by the session ID.
  const orderKey = session.metadata?.orderId ? { id: session.metadata.orderId } : { stripeSessionId: session.id };
  const moved = await prisma.shopOrder.updateMany({ where: { ...orderKey, status: 'pending' }, data: paidAt });
  if (moved.count === 0) {
    const existing = await prisma.shopOrder.findFirst({ where: orderKey });
    if (existing) return existing;
    // A payment with no pending order (for example from before baskets) is still recorded, as a single item.
    const created = await prisma.shopOrder.create({
      data: {
        siteId: site.id,
        stripeSessionId: session.id,
        itemName: String(session.metadata?.itemName || 'Shop item').slice(0, 120),
        amountPence: Number(session.amount_total) || 0,
        customerName: paidAt.customerName || 'Customer',
        customerEmail: paidAt.customerEmail || '',
        status: 'paid',
      },
    });
    await confirmPaidBookings({ site, settings: site.bookingSettings || {}, orderId: created.id });
    emailOwner(site.user, site, created);
    return created;
  }
  const order = await prisma.shopOrder.findFirst({ where: orderKey });
  // Held time slots in this order become real bookings now the payment has gone through.
  await confirmPaidBookings({ site, settings: site.bookingSettings || {}, orderId: order.id });
  emailOwner(site.user, site, order);
  return order;
};

// ---- Dated classes (owner) ----

// The owner's sign-in and plan check, shared by the class endpoints. Returns the site, or null after sending a reply.
const ownedShopSite = async (req, res) => {
  const site = await ownedSite(req, res);
  if (!site) return null;
  const user = await prisma.user.findUnique({ where: { id: req.userId } });
  if (!ownerAllowsShop(user)) {
    res.status(403).json({ error: 'The shop is included in Premium and above' });
    return null;
  }
  return site;
};

const contactOk = (contact) => !cleanEmail(contact?.email).error && !cleanPhone(contact?.phone).error;

const SETUP_PROMPT = `You help a small business owner set up what they sell on their website: products, classes or sessions, and the questions customers answer before they pay.
Talk plainly, in short British English sentences. Ask one question at a time when something is missing, such as a price, how many people a class allows, or when it runs.
Record what you learn with the tools. Only say something is recorded after a tool has confirmed it. You cannot publish the site, take payments or change prices online. The owner does that.`;

// The assistant fills in a draft of the shop. The draft is returned to the owner to check, and nothing is saved here.
const setupChat = async (req, res) => {
  try {
    const site = await ownedShopSite(req, res);
    if (!site) return;
    const message = String(req.body?.message || '').trim().slice(0, 1000);
    if (!message) return res.status(400).json({ error: 'Tell the assistant what you sell' });
    const nowMs = Date.now();
    const timezone = site.bookingSettings?.timezone || 'Europe/London';
    // The draft comes back from the browser, so each part is checked again before the assistant sees it.
    const incoming = req.body?.draft && typeof req.body.draft === 'object' ? req.body.draft : {};
    let draft = {};
    const items = incoming.shopItems ? cleanItems(incoming.shopItems) : null;
    if (items?.value) draft.shopItems = items.value;
    const classes = incoming.classes ? cleanClasses(incoming.classes, nowMs) : null;
    if (classes?.value) draft.classes = classes.value;
    const form = Array.isArray(incoming.shopForm) ? cleanForm(incoming.shopForm) : null;
    if (form) draft.shopForm = form;
    if (incoming.contact && contactOk(incoming.contact)) draft.contact = { email: String(incoming.contact.email), phone: String(incoming.contact.phone) };
    if (incoming.bookingSettings) {
      const booking = cleanSettings(incoming.bookingSettings);
      if (booking.value) draft.bookingSettings = booking.value;
    }

    const saved = itemsOf(site).map((item) => item.name).join(', ') || 'none';
    const context = `Business: ${site.title || site.slug}
Saved items: ${saved}
Draft so far:
${summarise(draft)}`;
    const apply = async (name, input) => {
      const result = await applyTool({ name, input, draft, timezone, nowMs, current: site.bookingSettings || {} });
      if (result.error) return { text: result.error, error: true };
      draft = result.draft;
      return { text: result.text, action: result.text };
    };
    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.chat);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    let outcome;
    try {
      outcome = await runToolLoop({ system: SETUP_PROMPT, context, request: message, tools: SETUP_TOOLS, apply, label: 'shop setup' });
    } catch (error) {
      await refundAiCredits(req.userId, CREDIT_COST.chat, charged.fromPurchased || 0);
      throw error;
    }
    res.json({ reply: outcome.reply || 'Done. Check the draft below, then apply it to your shop.', draft, actions: outcome.actions });
  } catch (error) {
    console.error('Shop setup assistant error:', error);
    const { respondAiError } = require('../lib/anthropic');
    if (respondAiError(res, error)) return;
    res.status(500).json({ error: 'The assistant could not finish that. Please try again.' });
  }
};

// Saves the order form questions. The name and email are always included.
const saveForm = async (req, res) => {
  try {
    const site = await ownedShopSite(req, res);
    if (!site) return;
    const form = cleanForm(Array.isArray(req.body?.fields) ? req.body.fields : []);
    if (!form) return res.status(400).json({ error: 'The order form needs at least one question' });
    await prisma.site.update({ where: { id: site.id }, data: { shopForm: form } });
    res.json({ form });
  } catch (error) {
    console.error('Save order form error:', error);
    res.status(500).json({ error: 'Could not save the order form' });
  }
};

// Turns the owner's words into a list of dates. Nothing is saved until the owner checks the list and saves it.
const previewClasses = async (req, res) => {
  try {
    const site = await ownedShopSite(req, res);
    if (!site) return;
    const instruction = String(req.body?.instruction || '').trim().slice(0, 300);
    const minutes = Math.round(Number(req.body?.minutes));
    if (!instruction) return res.status(400).json({ error: 'Describe the days and times the class runs' });
    if (!(minutes >= 15 && minutes <= 480)) return res.status(400).json({ error: 'Enter how long each class lasts, between 15 and 480 minutes' });
    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.chat);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    const timezone = site.bookingSettings?.timezone || 'Europe/London';
    const nowMs = Date.now();
    let rule;
    try {
      rule = await ruleFromText({ instruction, timezone, nowMs });
    } catch (error) {
      await refundAiCredits(req.userId, CREDIT_COST.chat, charged.fromPurchased || 0);
      if (!(error instanceof RuleError)) throw error;
      return res.status(400).json({ error: `Could not work out the dates: ${error.message}. Say which days, the start and end times, how often, and either an end date or how many months.` });
    }
    const occurrences = expandRule(rule, { minutes, timezone, nowMs });
    if (occurrences.length === 0) return res.status(400).json({ error: 'No dates fall in that pattern. Check the days and times.' });
    res.json({ occurrences, timezone, truncated: occurrences.length >= MAX_OCCURRENCES });
  } catch (error) {
    console.error('Preview classes error:', error);
    const { respondAiError } = require('../lib/anthropic');
    if (respondAiError(res, error)) return;
    res.status(500).json({ error: 'Could not make the dates' });
  }
};

// Saves the owner's checked list of classes. Dates that have already passed are dropped.
const saveClasses = async (req, res) => {
  try {
    const site = await ownedShopSite(req, res);
    if (!site) return;
    const cleaned = cleanClasses(req.body?.classes, Date.now());
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    await prisma.site.update({ where: { id: site.id }, data: { shopSchedule: cleaned.value } });
    res.json({ classes: cleaned.value });
  } catch (error) {
    console.error('Save classes error:', error);
    res.status(500).json({ error: 'Could not save the classes' });
  }
};

// The dated classes the shop page offers: only times with places left.
const publicClassOffers = async (site, nowMs = Date.now()) => {
  const classes = scheduleOf(site);
  if (classes.length === 0) return [];
  const rows = await prisma.booking.findMany({
    where: {
      siteId: site.id,
      serviceName: { in: classes.map((cls) => cls.name) },
      startsAt: { gte: new Date(nowMs) },
      OR: [{ status: { in: ['confirmed', 'requested'] } }, { status: 'held', holdUntil: { gt: new Date(nowMs) } }],
    },
    select: { startsAt: true, serviceName: true },
  });
  return classOffers({ classes, timezone: site.bookingSettings?.timezone || 'Europe/London', nowMs, rows });
};

// ---- Public endpoints (no sign-in) ----

const loadPublicSite = async (slug) => {
  const clean = String(slug || '').toLowerCase();
  const site = SLUG_PATTERN.test(clean) ? await prisma.site.findUnique({ where: { slug: clean }, include: { user: true } }) : null;
  // The shop page opens when there are items, bookings, or enquiry details to show.
  if (!site || !shopSections(site, site.user).available) return null;
  return site;
};

// Starts a payment for the basket: products, booked times, or both, in one Stripe payment.
// Prices and names come from the database. The visitor's answers are checked against the order form.
// Free bookings (for example a free class) skip payment and are booked straight away.
const startCheckout = async (req, res) => {
  try {
    const site = await loadPublicSite(req.params.slug);
    const back = site ? `https://${site.slug}.venture-pro.io` : FRONTEND_ORIGIN;
    if (!site) {
      return res.status(404).type('html').send(page('Not available', '<h1>The shop is not available</h1><p>This site is not selling anything right now.</p>'));
    }
    const owner = site.user;
    const basket = basketLines(site, req.body?.basket);
    if (basket.error) {
      return res.status(400).type('html').send(page('Check your basket', `<h1>Please check your basket</h1><p>${escapeHtml(basket.error)}</p><p><a href="${back}/shop">Back to the shop</a></p>`));
    }
    const sections = shopSections(site, owner);
    if (basket.slots.length > 0 && !sections.bookingOn) {
      return res.status(400).type('html').send(page('Bookings not available', `<h1>Bookings are not available</h1><p><a href="${back}/shop">Back to the shop</a></p>`));
    }
    // A basket with an item needs a delivery address. Bookings alone do not.
    const answers = checkAnswers(setDelivery(formOf(site), basket.lines.length > 0), req.body);
    if (answers.error) {
      return res.status(400).type('html').send(page('Check your order', `<h1>Please check your order</h1><p>${escapeHtml(answers.error)}</p><p><a href="${back}/shop">Back to the shop</a></p>`));
    }
    const customer = {
      name: String(answers.answers.name?.value || 'Customer').slice(0, 100),
      email: String(answers.answers.email?.value || '').slice(0, 254),
      phone: '',
      notes: String(answers.answers.notes?.value || '').slice(0, 500),
    };

    const settings = { ...(site.bookingSettings || {}), classes: scheduleOf(site) };
    const nowMs = Date.now();
    const priced = [];
    for (const slot of basket.slots) {
      const offer = offerFor(settings, slot.service, slot.startMs, nowMs);
      if (!offer) {
        return res.status(409).type('html').send(page('Time taken', `<h1>That time is no longer offered</h1><p>Please go back and choose another time.</p><p><a href="${back}/shop">Back to the shop</a></p>`));
      }
      priced.push({ startMs: slot.startMs, service: slot.service, offer });
    }
    const slotRequests = priced.map((entry) => ({ startMs: entry.startMs, service: entry.service }));
    const total = basket.totalPence + priced.reduce((sum, entry) => sum + entry.offer.pricePence, 0);
    const businessName = site.title || site.slug;
    if (total > 0 && !(owner.stripeAccountId && owner.paymentsEnabled)) {
      return res.status(409).type('html').send(page('Payments not ready', `<h1>Payments are not ready yet</h1><p>The business has not finished setting up card payments. Please try again later.</p><p><a href="${back}">Back to the site</a></p>`));
    }

    // Free bookings only: book now, no payment.
    if (total === 0) {
      const booked = await bookFreeSlots({ siteId: site.id, settings, requests: slotRequests, nowMs, customer });
      if (booked.error) {
        return res.status(409).type('html').send(page('Time taken', `<h1>That time is no longer free</h1><p>${escapeHtml(booked.error)}</p><p><a href="${back}/shop">Back to the shop</a></p>`));
      }
      const preset = presetOf(settings);
      for (const booking of booked.created) {
        emailCustomer({ booking, settings, businessName });
        if (preset.ownerEmail && owner.email) {
          sendEmail({ to: owner.email, ...ownerMessage({ booking, timezone: settings.timezone, businessName, requested: booking.status === 'requested', manageUrl: `${FRONTEND_ORIGIN}/bookings` }) });
        }
      }
      return res.redirect(303, `${back}/shop?order=thanks`);
    }

    // Paid: hold the time slots while the visitor pays. A held slot is taken, so nobody else can book it.
    let holds = [];
    if (priced.length > 0) {
      const held = await holdSlots({ siteId: site.id, settings, requests: slotRequests, nowMs, customer });
      if (held.error) {
        return res.status(409).type('html').send(page('Time taken', `<h1>That time is no longer free</h1><p>${escapeHtml(held.error)}</p><p><a href="${back}/shop">Back to the shop</a></p>`));
      }
      holds = held.created;
    }

    const summary = [
      ...basket.lines.map((line) => `${line.qty} × ${line.name}`),
      ...priced.map((entry) => `1 × ${entry.offer.serviceName}`),
    ].join(', ');
    const orderItems = [
      ...basket.lines.map((line) => ({ id: line.id, name: line.name, pricePence: line.pricePence, qty: line.qty })),
      ...priced.map((entry) => ({ type: 'slot', name: entry.offer.serviceName, startsAt: new Date(entry.startMs).toISOString(), pricePence: entry.offer.pricePence, qty: 1 })),
    ];

    // The order is saved before the Stripe session, so a payment can always find its order and its held slots.
    let order;
    try {
      order = await prisma.shopOrder.create({
        data: {
          siteId: site.id,
          stripeSessionId: `pending_${crypto.randomUUID()}`,
          itemName: summary.slice(0, 120),
          amountPence: total,
          customerName: customer.name,
          customerEmail: customer.email,
          status: 'pending',
          items: orderItems,
          details: answers.answers,
        },
      });
      if (holds.length) await prisma.booking.updateMany({ where: { id: { in: holds.map((booking) => booking.id) } }, data: { orderId: order.id } });
    } catch (error) {
      if (holds.length) await releaseHolds(holds.map((booking) => booking.id));
      throw error;
    }

    let session;
    try {
      const stripeLines = [
        ...basket.lines.map((line) => ({ quantity: line.qty, price_data: { currency: 'gbp', unit_amount: line.pricePence, product_data: { name: line.name } } })),
        // A free time slot in a mixed basket has nothing to charge, so it is left off the payment.
        ...priced
          .filter((entry) => entry.offer.pricePence > 0)
          .map((entry) => ({ quantity: 1, price_data: { currency: 'gbp', unit_amount: entry.offer.pricePence, product_data: { name: `${entry.offer.serviceName} · ${formatSlot(entry.startMs, settings.timezone || 'Europe/London')}` } } })),
      ];
      session = await getStripe().checkout.sessions.create(
        {
          mode: 'payment',
          line_items: stripeLines,
          customer_email: customer.email || undefined,
          // The payment window closes before the slot hold does.
          expires_at: Math.floor(nowMs / 1000) + SESSION_MINUTES * 60,
          success_url: `${API_ORIGIN}/api/shop/public/${site.slug}/complete?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${back}/shop`,
          metadata: { kind: 'shop', siteId: site.id, orderId: order.id, itemName: summary.slice(0, 480) },
        },
        { stripeAccount: owner.stripeAccountId }
      );
    } catch (error) {
      await prisma.shopOrder.delete({ where: { id: order.id } }).catch(() => {});
      if (holds.length) await releaseHolds(holds.map((booking) => booking.id));
      throw error;
    }
    await prisma.shopOrder.update({ where: { id: order.id }, data: { stripeSessionId: session.id } }).catch((error) => console.error('Could not save Stripe session id:', error));
    res.redirect(303, session.url);
  } catch (error) {
    console.error('Shop checkout error:', error);
    res.status(500).type('html').send(page('Something went wrong', '<h1>Something went wrong</h1><p>Please try again in a moment.</p>'));
  }
};

// The return page after payment. It checks the payment with Stripe and records the order.
const completeCheckout = async (req, res) => {
  try {
    const site = await loadPublicSite(req.params.slug);
    const back = site ? `https://${site.slug}.venture-pro.io` : FRONTEND_ORIGIN;
    const sessionId = String(req.query.session_id || '');
    if (!site || !/^cs_[A-Za-z0-9_]+$/.test(sessionId) || !site.user.stripeAccountId) {
      return res.status(404).type('html').send(page('Not found', `<h1>We could not find that payment</h1><p><a href="${back}">Back to the site</a></p>`));
    }
    const session = await getStripe().checkout.sessions.retrieve(sessionId, {}, { stripeAccount: site.user.stripeAccountId });
    if (session.metadata?.siteId !== site.id) {
      return res.status(404).type('html').send(page('Not found', `<h1>We could not find that payment</h1><p><a href="${back}">Back to the site</a></p>`));
    }
    const paid = session.payment_status === 'paid';
    if (paid) {
      await recordPaidSession(session, site.user.stripeAccountId);
      // Back on the shop, which clears the basket and says thank you.
      return res.redirect(303, `${back}/shop?order=thanks`);
    }
    res.type('html').send(
      page('Payment not completed', `<h1>Payment not completed</h1><p>Your payment has not gone through yet. If you were charged, please contact the business.</p><p><a href="${back}">Back to the site</a></p>`)
    );
  } catch (error) {
    console.error('Shop return page error:', error);
    res.status(500).type('html').send(page('Something went wrong', '<h1>Something went wrong</h1><p>Please contact the business to check your payment.</p>'));
  }
};

module.exports = { getShop, updateShop, updateContact, generateForm, saveForm, setupChat, previewClasses, saveClasses, startCheckout, completeCheckout, recordPaidSession, ownerAllowsShop, loadPublicSite, formOf, shopSections, publicClassOffers };
