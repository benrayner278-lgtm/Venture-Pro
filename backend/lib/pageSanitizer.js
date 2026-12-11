// Cleans the HTML and CSS the AI writes for a page, so it can be published without scripts or outside requests.
// Pages get no JavaScript, no forms and no external images. Graphics are inline SVG only.
const sanitizeHtml = require('sanitize-html');
const { FONTS } = require('./styleOptions');

const GENERIC_FONTS = new Set(['serif', 'sans-serif', 'monospace', 'system-ui', 'ui-sans-serif', 'ui-serif', 'ui-monospace', 'cursive', 'fantasy', 'emoji', 'math', 'fangsong', '-apple-system', 'segoe ui', 'arial', 'georgia', 'times new roman', 'inherit', 'initial', 'unset']);
const KNOWN_FONTS = new Set(GENERIC_FONTS);
for (const font of Object.values(FONTS)) {
  if (font.google) KNOWN_FONTS.add(font.google.toLowerCase());
  for (const part of font.family.split(',')) {
    const name = part.replace(/['"]/g, '').trim().toLowerCase();
    if (name) KNOWN_FONTS.add(name);
  }
}

const fontFamilyAllowed = (value) => {
  const cleaned = String(value || '').replace(/!important/gi, '').trim();
  if (/^var\(--font-(body|heading)\)$/i.test(cleaned)) return true;
  const parts = cleaned.split(',').map((part) => part.replace(/['"]/g, '').trim().toLowerCase()).filter(Boolean);
  return parts.length > 0 && parts.every((part) => KNOWN_FONTS.has(part));
};

const rewriteFontFamilies = (css) => String(css || '').replace(/([^{}]+)\{([^{}]*)\}/g, (rule, selector, body) => {
  const next = body.replace(/font-family\s*:\s*([^;]+)/gi, (prop, value) => {
    if (fontFamilyAllowed(value)) return prop;
    const heading = /\bh[1-6]\b|heading/i.test(selector);
    return `font-family: var(${heading ? '--font-heading' : '--font-body'})`;
  });
  return `${selector}{${next}}`;
});

const SVG_TAGS = ['svg', 'g', 'path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'text', 'tspan', 'defs', 'lineargradient', 'radialgradient', 'stop', 'pattern', 'clippath', 'use', 'symbol', 'title'];
const PAGE_TAGS = [
  'section', 'header', 'footer', 'nav', 'main', 'article', 'aside', 'div', 'span', 'p', 'a', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'img',
  'ul', 'ol', 'li', 'strong', 'em', 'b', 'i', 'small', 'br', 'hr', 'blockquote', 'figure', 'figcaption', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'details', 'summary', 'code', 'label', 'time',
];
const SVG_ATTRIBUTES = ['viewbox', 'xmlns', 'd', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'x2', 'y1', 'y2', 'width', 'height', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'transform', 'points', 'offset', 'stop-color', 'stop-opacity', 'gradientunits', 'gradienttransform', 'id', 'preserveaspectratio', 'font-family', 'font-size', 'font-weight', 'text-anchor', 'dominant-baseline', 'letter-spacing', 'clip-path', 'role', 'aria-hidden', 'focusable'];

// Only in-page links, mail, phone and web addresses are kept. Anything else is removed.
// /book is the booking page the site serves itself. Nothing else relative is allowed.
const HREF = /^(#[\w-]*|\/book|mailto:[^\s]+|tel:[^\s]+|https?:\/\/[^\s]+)$/i;

const sanitizeBody = (html) => {
  const cleaned = sanitizeHtml(String(html ?? ''), {
    allowedTags: [...PAGE_TAGS, ...SVG_TAGS],
    allowedAttributes: {
      '*': ['class', 'id', 'role', 'aria-label', 'aria-hidden', 'title'],
      a: ['href', 'title'],
      img: ['alt', 'data-image', 'data-stock', 'width', 'height'],
      ...Object.fromEntries(SVG_TAGS.map((tag) => [tag, SVG_ATTRIBUTES])),
    },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    allowedSchemesAppliedToAttributes: ['href'],
    allowedSchemesByTag: { img: ['data'] },
    allowVulnerableTags: false,
    disallowedTagsMode: 'discard',
    transformTags: {
      a: (tag, attribs) => ({ tagName: 'a', attribs: HREF.test(attribs.href || '') ? { ...attribs, ...(attribs.href.startsWith('http') ? { rel: 'noopener', target: '_blank' } : {}) } : { href: '#top' } }),
    },
  });
  // A stray style attribute can carry a url() or an expression, so it is removed with any unsafe value.
  return cleaned.replace(/\sstyle="[^"]*"/gi, '').replace(/\son\w+="[^"]*"/gi, '');
};

// Drops anything in the CSS that can load something or run code. Only inline data images are allowed.
// Animation is allowed: @keyframes, animation, transition, transform, gradients, mix-blend-mode, clip-path and backdrop-filter.
const sanitizeCss = (css) => {
  let text = String(css ?? '').slice(0, 40000);
  // '<' can close the style tag. A backslash and hex digits is a CSS escape, so those are removed
  // before they can spell url( or a character that closes the style tag.
  text = text.replace(/</g, '');
  // A short hex escape can spell url( or a tag. Escapes for real punctuation, such as a quote, stay.
  text = text.replace(/\\([0-9a-f]{1,6})[ \t]?/gi, (match, hex) => (parseInt(hex, 16) <= 0x7e ? '' : match));
  text = text.replace(/<\/?style[^>]*>/gi, '');
  text = text.replace(/@import[^;]*;?/gi, '');
  text = text.replace(/image-set\s*\([^)]*\)/gi, 'none');
  text = text.replace(/image\s*\([^)]*\)/gi, 'none');
  text = text.replace(/url\(\s*(['"]?)(?!data:image\/(?:svg\+xml|png|webp|gif);)[^)]*\)/gi, 'none');
  text = text.replace(/expression\s*\(|behavior\s*:|-moz-binding|javascript\s*:/gi, '');
  // A page must not be able to hide the Made with Venture-Pro link.
  text = text.replace(/[^{}]*?(?:vp-made-with|venture-pro|made-with)[^{]*\{[^}]*\}/gi, '');
  return rewriteFontFamilies(text);
};

// Downloaded HTML is opened with no server headers, so the file has to carry its own policy.
// Google Fonts are allowed so a downloaded page keeps the typefaces it was designed with.
const EXPORT_CSP = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'">`;

const withExportPolicy = (html) => {
  const text = String(html || '');
  if (/<head[^>]*>/i.test(text)) return text.replace(/<head[^>]*>/i, (open) => `${open}\n${EXPORT_CSP}`);
  return `<!doctype html><html><head>${EXPORT_CSP}</head><body>${text}</body></html>`;
};

module.exports = { sanitizeBody, sanitizeCss, withExportPolicy };
