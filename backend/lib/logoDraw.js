// Draws a logo as SVG from its settings. This is a port of frontend/lib/logoSvg.ts, so the server can preview a logo
// exactly as the builder shows it. Keep the two in step when either changes.
const fs = require('fs');
const path = require('path');

const LOGO_WIDTH = 800;
const LOGO_HEIGHT = 400;

// Icons are drawn inside a 100 by 100 box.
const ICON_SHAPES = {
  circle: '<circle cx="50" cy="50" r="46"/>',
  square: '<rect x="6" y="6" width="88" height="88" rx="14"/>',
  triangle: '<polygon points="50,6 96,90 4,90"/>',
  hexagon: '<polygon points="50,4 92,27 92,73 50,96 8,73 8,27"/>',
  star: '<polygon points="50,4 61,36 95,36 68,57 78,90 50,70 22,90 32,57 5,36 39,36"/>',
  diamond: '<polygon points="50,4 96,50 50,96 4,50"/>',
  bolt: '<polygon points="58,4 18,56 46,56 40,96 82,40 54,40 62,4"/>',
  leaf: '<path d="M10 90 C10 40 40 10 90 10 C90 60 60 90 10 90 Z"/>',
  shield: '<path d="M50 4 L92 18 L92 50 C92 74 74 90 50 96 C26 90 8 74 8 50 L8 18 Z"/>',
  heart: '<path d="M50 88 C20 66 6 50 6 32 C6 18 17 8 30 8 C39 8 46 13 50 20 C54 13 61 8 70 8 C83 8 94 18 94 32 C94 50 80 66 50 88 Z"/>',
  arrow: '<polygon points="50,4 92,50 66,50 66,96 34,96 34,50 8,50"/>',
};

// Each font names its family for the SVG and the font files used to draw it. Bold falls back to regular where
// a weight is not in the package.
const FONT_PACKAGES = {
  inter: { family: 'Inter', dir: 'inter', regular: 'Inter_400Regular.ttf', bold: 'Inter_700Bold.ttf' },
  montserrat: { family: 'Montserrat', dir: 'montserrat', regular: 'Montserrat_400Regular.ttf', bold: 'Montserrat_700Bold.ttf' },
  poppins: { family: 'Poppins', dir: 'poppins', regular: 'Poppins_400Regular.ttf', bold: 'Poppins_700Bold.ttf' },
  space: { family: 'Space Grotesk', dir: 'space-grotesk', regular: 'SpaceGrotesk_400Regular.ttf', bold: 'SpaceGrotesk_700Bold.ttf' },
  oswald: { family: 'Oswald', dir: 'oswald', regular: 'Oswald_400Regular.ttf', bold: 'Oswald_700Bold.ttf' },
  bebas: { family: 'Bebas Neue', dir: 'bebas-neue', regular: 'BebasNeue_400Regular.ttf', bold: 'BebasNeue_400Regular.ttf' },
  playfair: { family: 'Playfair Display', dir: 'playfair-display', regular: 'PlayfairDisplay_400Regular.ttf', bold: 'PlayfairDisplay_700Bold.ttf' },
  dmserif: { family: 'DM Serif Display', dir: 'dm-serif-display', regular: 'DMSerifDisplay_400Regular.ttf', bold: 'DMSerifDisplay_400Regular.ttf' },
  nunito: { family: 'Nunito', dir: 'nunito', regular: 'Nunito_400Regular.ttf', bold: 'Nunito_700Bold.ttf' },
  lora: { family: 'Lora', dir: 'lora', regular: 'Lora_400Regular.ttf', bold: 'Lora_700Bold.ttf' },
  merriweather: { family: 'Merriweather', dir: 'merriweather', regular: 'Merriweather_400Regular.ttf', bold: 'Merriweather_700Bold.ttf' },
  mono: { family: 'Roboto Mono', dir: 'roboto-mono', regular: 'RobotoMono_400Regular.ttf', bold: 'RobotoMono_700Bold.ttf' },
  // These faces are already on the computer. The PNG falls back to Inter when the file is not bundled.
  system: { family: 'system-ui, sans-serif' },
  georgia: { family: 'Georgia, serif' },
};

// The font files the renderer needs, found in the installed @expo-google-fonts packages.
const fontFiles = () => {
  const files = [];
  for (const font of Object.values(FONT_PACKAGES)) {
    if (!font.dir) continue;
    const folder = path.dirname(require.resolve(`@expo-google-fonts/${font.dir}/package.json`));
    const weights = [font.regular, font.bold];
    for (const file of weights) {
      const found = fs.readdirSync(folder, { recursive: true }).find((name) => String(name).endsWith(file));
      if (found) files.push(path.join(folder, found));
    }
  }
  return [...new Set(files)];
};

const escapeXml = (text) =>
  String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const paintAttrs = (shape, accent) => {
  const width = shape.strokeWidth || 6;
  if (shape.fill === 'none' || shape.type === 'line') {
    return `fill="none" stroke="${accent}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"`;
  }
  return `fill="${accent}"`;
};

const markPaint = (settings) => (settings.gradient ? 'url(#vp-mark-gradient)' : settings.accent);

const gradientDef = (settings) => {
  if (!settings.gradient) return '';
  const rad = ((settings.gradient.angle - 90) * Math.PI) / 180;
  const x = Math.cos(rad) / 2;
  const y = Math.sin(rad) / 2;
  const n = (value) => Math.round((0.5 + value) * 1000) / 1000;
  return `<defs><linearGradient id="vp-mark-gradient" x1="${n(-x)}" y1="${n(-y)}" x2="${n(x)}" y2="${n(y)}"><stop offset="0%" stop-color="${settings.gradient.from}"/><stop offset="100%" stop-color="${settings.gradient.to}"/></linearGradient></defs>`;
};

const shapeMarkup = (shape, accent) => {
  const paint = paintAttrs(shape, accent);
  switch (shape.type) {
    case 'path':
      return `<path d="${escapeXml(shape.d)}" ${paint}/>`;
    case 'circle':
      return `<circle cx="${shape.cx}" cy="${shape.cy}" r="${shape.r}" ${paint}/>`;
    case 'ellipse':
      return `<ellipse cx="${shape.cx}" cy="${shape.cy}" rx="${shape.rx}" ry="${shape.ry}" ${paint}/>`;
    case 'rect':
      return `<rect x="${shape.x}" y="${shape.y}" width="${shape.width}" height="${shape.height}" rx="${shape.rx}" ${paint}/>`;
    case 'polygon':
      return `<polygon points="${escapeXml(shape.points)}" ${paint}/>`;
    case 'line':
      return `<line x1="${shape.x1}" y1="${shape.y1}" x2="${shape.x2}" y2="${shape.y2}" ${paint}/>`;
    default:
      return '';
  }
};

// Shrinks the text so a long name still fits in the space for it.
const fitSize = (text, maxSize, maxWidth) => {
  const width = Math.max(text.length, 1) * maxSize * 0.62;
  return width > maxWidth ? Math.max(24, Math.floor(maxWidth / (Math.max(text.length, 1) * 0.62))) : maxSize;
};

// The area of the logo that the site header shows, per layout, in the 800 by 400 logo space.
const HEADER_CROPS = {
  side: '96 96 680 184',
  stacked: '24 24 752 316',
  wordmark: '24 120 752 200',
};

const buildLogoSvg = (settings, options = {}) => {
  const hasCustom = settings.icon === 'custom' && Array.isArray(settings.shapes) && settings.shapes.length > 0;
  const hasMark = hasCustom || (settings.icon !== 'custom' && Boolean(ICON_SHAPES[settings.icon]));
  const font = FONT_PACKAGES[settings.font] || FONT_PACKAGES.inter;
  const name = settings.uppercase ? settings.name.toUpperCase() : settings.name;
  const shownName = name || 'Your name';
  const tagline = settings.tagline;

  const background =
    settings.background === 'light'
      ? `<rect width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" fill="#ffffff"/>`
      : settings.background === 'dark'
        ? `<rect width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" fill="#0b0b10"/>`
        : settings.background === 'custom'
          ? `<rect width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" fill="${settings.customBackground || '#ffffff'}"/>`
          : '';

  const paint = markPaint(settings);
  const iconSvg = (x, y, size) => {
    const inner = hasCustom
      ? settings.shapes.map((shape) => shapeMarkup(shape, paint)).join('')
      : ICON_SHAPES[settings.icon] || '';
    return inner ? `<g transform="translate(${x} ${y}) scale(${size / 100})" fill="${paint}">${inner}</g>` : '';
  };

  let body = '';
  if (settings.layout === 'stacked') {
    const size = fitSize(shownName, 80, LOGO_WIDTH - 80);
    body += iconSvg(325, 30, 150);
    body += `<text x="400" y="${tagline ? 268 : 300}" text-anchor="middle" font-family="${font.family}" font-weight="700" font-size="${size}" fill="${settings.primary}">${escapeXml(shownName)}</text>`;
    if (tagline) {
      body += `<text x="400" y="318" text-anchor="middle" font-family="${font.family}" font-size="28" fill="${settings.primary}" opacity="0.7">${escapeXml(tagline)}</text>`;
    }
  } else if (settings.layout === 'wordmark') {
    const size = fitSize(shownName, 92, LOGO_WIDTH - 80);
    body += `<text x="400" y="${tagline ? 200 : 230}" text-anchor="middle" font-family="${font.family}" font-weight="700" font-size="${size}" fill="${settings.primary}">${escapeXml(shownName)}</text>`;
    if (tagline) {
      body += `<rect x="340" y="232" width="120" height="4" fill="${settings.accent}"/>`;
      body += `<text x="400" y="290" text-anchor="middle" font-family="${font.family}" font-size="28" fill="${settings.primary}" opacity="0.7">${escapeXml(tagline)}</text>`;
    }
  } else {
    const iconX = 110;
    const textX = hasMark ? 320 : 110;
    const size = fitSize(shownName, 84, LOGO_WIDTH - textX - 40);
    const nameY = tagline ? 190 : 225;
    body += iconSvg(iconX, 110, 160);
    body += `<text x="${textX}" y="${nameY}" font-family="${font.family}" font-weight="700" font-size="${size}" fill="${settings.primary}">${escapeXml(shownName)}</text>`;
    if (tagline) {
      body += `<text x="${textX}" y="${nameY + 48}" font-family="${font.family}" font-size="28" fill="${settings.primary}" opacity="0.7">${escapeXml(tagline)}</text>`;
    }
  }

  // The site header shows a tight crop of the logo. Each layout has its own crop, so the mark and name fill it.
  const crop = HEADER_CROPS[settings.layout] || HEADER_CROPS.side;
  const viewBox = options.header ? crop : `0 0 ${LOGO_WIDTH} ${LOGO_HEIGHT}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}">${gradientDef(settings)}${background}${body}</svg>`;
};

// The icon alone on a solid square, for the browser tab. Returns null when the logo has no icon.
const buildMarkSvg = (settings, size = 64) => {
  const hasCustom = settings.icon === 'custom' && Array.isArray(settings.shapes) && settings.shapes.length > 0;
  const paint = markPaint(settings);
  const inner = hasCustom
    ? settings.shapes.map((shape) => shapeMarkup(shape, paint)).join('')
    : ICON_SHAPES[settings.icon] || '';
  if (!inner) return null;
  const tile = settings.background === 'dark' ? '#0b0b10' : settings.background === 'custom' ? settings.customBackground || '#ffffff' : '#ffffff';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${gradientDef(settings)}<rect width="100" height="100" rx="22" fill="${tile}"/><g transform="translate(18 18) scale(0.64)" fill="${paint}">${inner}</g></svg>`;
};

module.exports = { buildLogoSvg, buildMarkSvg, fontFiles, LOGO_WIDTH, LOGO_HEIGHT };
