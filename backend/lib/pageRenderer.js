// Builds a complete page from the AI's markup and styles. The palette and fonts are exposed as CSS variables,
// so the AI's own styles can use them. Anything unsafe is removed first (see pageSanitizer.js).
const { FONTS, googleFontsLink } = require('./styleOptions');
const { contrast } = require('./designBrief');
const { sanitizeBody, sanitizeCss } = require('./pageSanitizer');
const { faviconLink, renderLogoHeaderPng } = require('./logoRender');
const { cleanLogo } = require('./logoSpec');
const { namesMatch } = require('./kitMatch');

const HEX = /^#[0-9a-fA-F]{6}$/;
const PHOTO = /^data:image\/(?:jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const STOCK = PHOTO;
const IMAGE_TAG = /<img\b([^>]*)>/gi;
const FALLBACK_PALETTE = { bg: '#ffffff', surface: '#f5f5f5', text: '#111111', muted: '#555555', accent: '#2563eb', accentText: '#ffffff', border: '#e5e5e5' };

const escapeHtml = (text) =>
  String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Keeps the palette only if every colour is valid and the text and button colours read clearly.
const cleanPage = (palette) => {
  const colours = palette && typeof palette === 'object' ? palette : {};
  const valid = Object.keys(FALLBACK_PALETTE).every((key) => HEX.test(colours[key]));
  if (!valid || contrast(colours.text, colours.bg) < 4.5 || contrast(colours.accentText, colours.accent) < 3) return FALLBACK_PALETTE;
  return Object.fromEntries(Object.keys(FALLBACK_PALETTE).map((key) => [key, colours[key]]));
};

const cleanFontKey = (key, fallback) => (FONTS[key] ? key : fallback);

const attribute = (attrs, name) => (attrs.match(new RegExp(`\\s${name}="([^"]*)"`, 'i')) || [])[1];

// Puts the owner's uploaded photo in each picture slot. A slot with no upload uses its stock photo when one was found,
// and otherwise becomes a neutral block.
const resolveImages = (html, images = {}, stock = {}) =>
  html.replace(IMAGE_TAG, (tag, attrs) => {
    const alt = escapeHtml(attribute(attrs, 'alt') || '');
    const photo = images[attribute(attrs, 'data-image')];
    if (photo && PHOTO.test(photo)) return `<img src="${photo}" alt="${alt}" loading="lazy">`;
    const query = attribute(attrs, 'data-stock');
    const stockPhoto = query && stock[query.trim()];
    if (stockPhoto && STOCK.test(stockPhoto)) return `<img src="${stockPhoto}" alt="${alt}" loading="lazy">`;
    return `<div class="img-slot" role="img" aria-label="${alt}"${query ? ` data-stock="${escapeHtml(query)}"` : ''}></div>`;
  });

// Wraps safe html and css in the full document. Callers must make both safe first.
const renderDocument = ({ brand, palette, fonts, html, css }) => {
  const colours = cleanPage(palette);
  const headingFont = cleanFontKey(fonts?.heading, 'inter');
  const bodyFont = cleanFontKey(fonts?.body, 'inter');
  const name = escapeHtml(brand?.name || 'Website');
  const variables = Object.entries(colours)
    .map(([key, value]) => `--${key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}:${value};`)
    .join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
${faviconLink(brand?.logo)}
${googleFontsLink({ headingFont, bodyFont })}
<style>
:root{${variables}--font-heading:${FONTS[headingFont].family};--font-body:${FONTS[bodyFont].family}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--text);font-family:var(--font-body);line-height:1.55;-webkit-font-smoothing:antialiased}
h1,h2,h3,h4{font-family:var(--font-heading);line-height:1.1;margin:0 0 .5em}
p{margin:0 0 1em}
a{color:inherit}
img,svg{max-width:100%;height:auto;display:block}
.img-slot{display:block;width:100%;aspect-ratio:4/3;background:var(--surface);border:1px dashed var(--border);border-radius:12px}
${css}
</style>
</head>
<body>
${html}
</body>
</html>`;
};

// Returns the full HTML document for a page. Input: { brand, palette, fonts, body, css, images, stock }, where images maps keys
// to JPEG data URLs and stock maps search words to stock JPEG data URLs.
// The owner's contact details, added at the bottom of the page so visitors can always reach the business.
// Each value is escaped, and the email is only linked when it looks like an address.
const contactBlock = (contact) => {
  if (!contact || typeof contact !== 'object') return '';
  const email = String(contact.email || '').trim();
  const phone = String(contact.phone || '').trim();
  const address = String(contact.address || '').trim();
  const hours = String(contact.hours || '').trim();
  const lines = [
    email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>` : email && escapeHtml(email),
    phone && escapeHtml(phone),
    address && escapeHtml(address),
    hours && escapeHtml(hours),
  ].filter(Boolean);
  if (lines.length === 0) return '';
  return `<footer data-contact="true" style="padding:40px 20px;border-top:1px solid var(--border);text-align:center;color:var(--muted);font-size:15px;line-height:1.8"><div style="display:flex;flex-wrap:wrap;gap:8px 24px;justify-content:center">${lines.map((line) => `<span>${line}</span>`).join('')}</div></footer>`;
};

// Uses the owner's saved logo in the header when it belongs to this business, and drops an icon the page drew instead.
const placeSavedLogo = (html, logo, businessName) => {
  if (!logo || typeof logo !== 'object') return html;
  const spec = cleanLogo(logo);
  if (!namesMatch(spec.name, businessName)) return html;
  let mark = '';
  try {
    const png = renderLogoHeaderPng(spec).toString('base64');
    mark = `<img class="brand-logo" src="data:image/png;base64,${png}" alt="${escapeHtml(spec.name)}" height="52">`;
  } catch (error) {
    console.error('Header logo error:', error.message);
    return html;
  }
  if (!/<header\b/i.test(html)) return `${mark}${html}`;
  return html.replace(/<header\b[^>]*>[\s\S]*?<\/header>/i, (header) => {
    const stripped = header.replace(/<svg\b[\s\S]*?<\/svg>/i, '');
    return stripped.replace(/<header\b[^>]*>/i, (open) => `${open}${mark}`);
  });
};

const renderPage = ({ brand, palette, fonts, body, css, images, stock, contact }) =>
  renderDocument({
    brand,
    palette,
    fonts,
    html: placeSavedLogo(resolveImages(sanitizeBody(body), images, stock), brand?.logo, brand?.name) + contactBlock(contact),
    css: sanitizeCss(css),
  });

// The badge is hard to hide: page CSS cannot override an inline !important on display, size and position.
const madeWithHtml = (referralCode) => {
  const ref = typeof referralCode === 'string' && /^[a-f0-9]{8}$/.test(referralCode) ? `?ref=${referralCode}` : '';
  const style = 'display:block!important;visibility:visible!important;opacity:1!important;position:static!important;width:auto!important;height:auto!important;min-height:16px!important;max-height:none!important;font-size:12px!important;line-height:1.4!important;text-align:center!important;margin:14px 0 0!important;overflow:visible!important;clip:auto!important;transform:none!important;color:inherit!important';
  return `<p id="vp-made-with" style="${style}">Made with <a href="https://www.venture-pro.io/signup${ref}" rel="noopener" style="display:inline!important;visibility:visible!important;opacity:1!important;font-size:12px!important;color:inherit!important">Venture-Pro</a></p>`;
};

module.exports = { renderPage, renderDocument, madeWithHtml, placeSavedLogo };
