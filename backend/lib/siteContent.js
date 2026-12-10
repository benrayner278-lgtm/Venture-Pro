const { SECTION_TYPES } = require('./websiteEdits');
const { sanitizeDesign } = require('./designBrief');
const { FONTS } = require('./styleOptions');
const { cleanEmail, cleanPhone } = require('./accountFields');

const HEX = /^#[0-9a-fA-F]{6}$/;
const PAGE_COLOURS = ['bg', 'surface', 'text', 'muted', 'accent', 'accentText', 'border'];
const ITEM_KEYS = ['title', 'description', 'tag', 'photoQuery', 'question', 'answer', 'image'];
const TIER_KEYS = ['title', 'description', 'tag', 'price', 'button', 'features'];

// Keys kept for each section. Anything else is dropped.
const FIELDS_BY_TYPE = {
  hero: ['type', 'layout', 'eyebrow', 'headline', 'subheadline', 'primaryCta', 'secondaryCta', 'image'],
  text: ['type', 'layout', 'eyebrow', 'title', 'intro', 'paragraphs', 'body'],
  cards: ['type', 'layout', 'title', 'intro', 'items'],
  steps: ['type', 'layout', 'title', 'intro', 'items'],
  gallery: ['type', 'layout', 'title', 'intro', 'items'],
  pricing: ['type', 'layout', 'title', 'intro', 'tiers'],
  faq: ['type', 'layout', 'title', 'intro', 'items'],
  contact: ['type', 'layout', 'title', 'intro', 'email', 'phone', 'button', 'body'],
  cta: ['type', 'layout', 'eyebrow', 'headline', 'subheadline', 'primaryCta', 'secondaryCta', 'button'],
  custom: ['type', 'layout', 'title', 'body'],
};

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');

const cleanItem = (item, keys) => {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
  const next = {};
  for (const key of keys) {
    if (key === 'features' && Array.isArray(item.features)) {
      next.features = item.features.filter((line) => typeof line === 'string').slice(0, 8).map((line) => line.slice(0, 120));
    } else if (typeof item[key] === 'string') {
      next[key] = item[key].trim().slice(0, 400);
    }
  }
  return Object.keys(next).length ? next : null;
};

const cleanSection = (section) => {
  if (!section || typeof section !== 'object' || !SECTION_TYPES.includes(section.type)) return null;
  const allowed = FIELDS_BY_TYPE[section.type] || ['type'];
  const next = { type: section.type };
  for (const key of allowed) {
    if (key === 'type') continue;
    if (key === 'paragraphs' && Array.isArray(section.paragraphs)) {
      next.paragraphs = section.paragraphs.filter((line) => typeof line === 'string').slice(0, 8).map((line) => line.slice(0, 600));
    } else if (key === 'items' && Array.isArray(section.items)) {
      next.items = section.items.map((item) => cleanItem(item, ITEM_KEYS)).filter(Boolean).slice(0, 12);
    } else if (key === 'tiers' && Array.isArray(section.tiers)) {
      next.tiers = section.tiers.map((item) => cleanItem(item, TIER_KEYS)).filter(Boolean).slice(0, 6);
    } else if (typeof section[key] === 'string') {
      next[key] = section[key].trim().slice(0, key === 'body' ? 4000 : 300);
    }
  }
  return next;
};

// Page-format sites may omit sections. A section site, or a sections value that is not a list, is refused.
const sectionsError = (content) => {
  const page = content?.format === 'page';
  if (page && content.sections === undefined) return '';
  if (!Array.isArray(content?.sections) || content.sections.length < 1 || content.sections.length > 30) {
    return 'A site needs between 1 and 30 sections';
  }
  return '';
};

const cleanPagePalette = (palette) => {
  if (!palette || typeof palette !== 'object' || Array.isArray(palette)) return undefined;
  const next = {};
  for (const key of PAGE_COLOURS) {
    if (HEX.test(palette[key] || '')) next[key] = palette[key];
  }
  return Object.keys(next).length ? next : undefined;
};

const cleanPageFonts = (fonts) => {
  if (!fonts || typeof fonts !== 'object' || Array.isArray(fonts)) return undefined;
  const next = {};
  if (FONTS[fonts.heading]) next.heading = fonts.heading;
  if (FONTS[fonts.body]) next.body = fonts.body;
  return Object.keys(next).length ? next : undefined;
};

// Blank when the value is not a real email or phone. Address and hours with < or > are refused.
const contactProblem = (contact) => {
  if (!contact || typeof contact !== 'object') return '';
  const address = typeof contact.address === 'string' ? contact.address : '';
  const hours = typeof contact.hours === 'string' ? contact.hours : '';
  if (/[<>]/.test(address) || /[<>]/.test(hours)) return 'Address and hours cannot contain < or >';
  return '';
};

const cleanContact = (contact) => {
  const email = cleanEmail(contact.email);
  const phone = cleanPhone(contact.phone);
  return {
    phone: phone.phone || '',
    email: email.email || '',
    address: text(contact.address, 300),
    hours: text(contact.hours, 200),
  };
};

module.exports = {
  FIELDS_BY_TYPE,
  sectionsError,
  cleanSection,
  cleanPagePalette,
  cleanPageFonts,
  contactProblem,
  cleanContact,
  sanitizeDesign,
};
