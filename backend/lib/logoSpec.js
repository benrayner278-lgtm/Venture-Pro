// A logo is described as data, not as raw SVG. The AI writes this description, and the server checks every value
// before the page draws it. Nothing from the AI reaches the page as markup.
const { FONTS } = require('./styleOptions');
const { MARK_IDS, shapesFor } = require('./logoMarks');
const ICONS = ['circle', 'square', 'triangle', 'hexagon', 'star', 'diamond', 'bolt', 'leaf', 'shield', 'heart', 'arrow'];
const FONT_KEYS = Object.keys(FONTS);
const LAYOUTS = ['side', 'stacked', 'wordmark'];
const BACKGROUNDS = ['light', 'dark', 'transparent', 'custom'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9 ,.\-]{1,400}$/;
const MAX_SHAPES = 16;

const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const coord = (value, fallback = 50) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(100, Math.max(0, Math.round(n * 10) / 10)) : fallback;
};

// An outline stays an outline. A missing width on an outline falls back to a stroke that still reads when small.
const paintOf = (shape) => {
  const width = Number(shape.strokeWidth);
  const strokeWidth = Number.isFinite(width) ? Math.min(16, Math.max(1, Math.round(width))) : 8;
  if (shape.fill === 'none') return { fill: 'none', strokeWidth };
  return Number.isFinite(width) ? { strokeWidth } : {};
};

// Keeps only shapes that can be drawn safely inside the 100 by 100 icon box.
const cleanShape = (shape) => {
  if (!shape || typeof shape !== 'object') return null;
  const paint = paintOf(shape);
  switch (shape.type) {
    case 'path':
      return PATH_DATA.test(shape.d || '') ? { type: 'path', d: shape.d, ...paint } : null;
    case 'circle':
      return { type: 'circle', cx: coord(shape.cx), cy: coord(shape.cy), r: coord(shape.r, 20), ...paint };
    case 'ellipse':
      return { type: 'ellipse', cx: coord(shape.cx), cy: coord(shape.cy), rx: coord(shape.rx, 20), ry: coord(shape.ry, 12), ...paint };
    case 'rect':
      return { type: 'rect', x: coord(shape.x), y: coord(shape.y), width: coord(shape.width, 20), height: coord(shape.height, 20), rx: coord(shape.rx, 0), ...paint };
    case 'polygon': {
      const numbers = String(shape.points || '').match(/-?\d+(\.\d+)?/g) || [];
      if (numbers.length < 6 || numbers.length % 2 !== 0) return null;
      const points = [];
      for (let i = 0; i < numbers.length; i += 2) points.push(`${coord(numbers[i])},${coord(numbers[i + 1])}`);
      return { type: 'polygon', points: points.join(' '), ...paint };
    }
    case 'line':
      return { type: 'line', x1: coord(shape.x1), y1: coord(shape.y1), x2: coord(shape.x2), y2: coord(shape.y2), ...paint };
    default:
      return null;
  }
};

// Returns a logo that is safe to draw, filling in anything missing or invalid with sensible defaults.
const cleanLogo = (raw) => {
  const source = raw && typeof raw === 'object' ? raw : {};
  // A named mark is drawn as given. A preset icon ignores any extra shapes. Custom shapes are used only when neither is set.
  const mark = MARK_IDS.includes(source.mark) ? source.mark : '';
  const preset = !mark && ICONS.includes(source.icon) ? source.icon : '';
  const customShapes = (Array.isArray(source.shapes) ? source.shapes : []).slice(0, MAX_SHAPES).map(cleanShape).filter(Boolean);
  const shapes = mark ? shapesFor(mark).map(cleanShape).filter(Boolean) : preset ? [] : customShapes;
  return {
    name: clip(source.name, 60),
    tagline: clip(source.tagline, 80),
    mark,
    icon: shapes.length ? 'custom' : preset || 'circle',
    shapes,
    layout: LAYOUTS.includes(source.layout) ? source.layout : 'side',
    font: FONT_KEYS.includes(source.font) ? source.font : 'inter',
    primary: HEX.test(source.primary) ? source.primary : '#111111',
    accent: HEX.test(source.accent) ? source.accent : '#2563eb',
    background: BACKGROUNDS.includes(source.background) ? source.background : 'light',
    customBackground: HEX.test(source.customBackground) ? source.customBackground : '#ffffff',
    uppercase: source.uppercase === true,
    gradient: cleanGradient(source.gradient),
  };
};

// A gradient is optional. A missing or invalid one is dropped, and the mark stays a flat colour.
const cleanGradient = (value) => {
  if (!value || typeof value !== 'object') return null;
  const angle = Number(value.angle);
  if (!HEX.test(value.from) || !HEX.test(value.to) || !Number.isFinite(angle) || angle < 0 || angle > 360) return null;
  return { from: value.from, to: value.to, angle: Math.round(angle) };
};

module.exports = { cleanLogo, ICONS, FONT_KEYS, LAYOUTS, BACKGROUNDS };
