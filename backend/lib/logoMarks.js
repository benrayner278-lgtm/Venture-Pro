// Drawn marks the logo designer can choose. Each one is a few shapes in a 100 by 100 box, built to
// stay readable at the size of a browser tab icon. The model picks a mark. It does not invent the geometry.
const MARKS = [
  {
    id: 'ring',
    idea: 'a circle with a small centre, for a precise, calm or clinical brand',
    shapes: [
      { type: 'circle', cx: 50, cy: 50, r: 36, fill: 'none', strokeWidth: 7 },
      { type: 'circle', cx: 50, cy: 50, r: 7 },
    ],
  },
  {
    id: 'peak',
    idea: 'a single peak, for craft, the outdoors, building or ambition',
    shapes: [{ type: 'polygon', points: '50,12 90,84 10,84' }],
  },
  {
    id: 'horizon',
    idea: 'a circle cut by a horizon, for a place, property, travel or a calm service',
    shapes: [
      { type: 'circle', cx: 50, cy: 50, r: 34, fill: 'none', strokeWidth: 7 },
      { type: 'line', x1: 18, y1: 58, x2: 82, y2: 58, strokeWidth: 7 },
    ],
  },
  {
    id: 'arc',
    idea: 'an open arc, for growth, care, a welcome or a trade that is starting',
    shapes: [{ type: 'path', d: 'M16 68 A34 34 0 1 1 84 68', fill: 'none', strokeWidth: 8 }],
  },
  {
    id: 'bars',
    idea: 'three rising bars, for a workshop, a city trade or measured progress',
    shapes: [
      { type: 'rect', x: 16, y: 52, width: 16, height: 32, rx: 3 },
      { type: 'rect', x: 42, y: 32, width: 16, height: 52, rx: 3 },
      { type: 'rect', x: 68, y: 14, width: 16, height: 70, rx: 3 },
    ],
  },
  {
    id: 'sprout',
    idea: 'a stem and two leaves, for food, plants, care or something newly started',
    shapes: [
      { type: 'line', x1: 50, y1: 88, x2: 50, y2: 48, strokeWidth: 7 },
      { type: 'path', d: 'M50 50 C34 50 18 38 20 26 C36 28 46 40 50 50 Z' },
      { type: 'path', d: 'M50 42 C66 34 84 22 88 12 C74 20 60 32 50 42 Z' },
    ],
  },
  {
    id: 'seal',
    idea: 'a ring around a diamond, for trust, a premium service or a maker',
    shapes: [
      { type: 'circle', cx: 50, cy: 50, r: 38, fill: 'none', strokeWidth: 6 },
      { type: 'polygon', points: '50,24 74,50 50,76 26,50' },
    ],
  },
  {
    id: 'link',
    idea: 'two overlapping rings, for a partnership, a community or a connection',
    shapes: [
      { type: 'circle', cx: 36, cy: 50, r: 22, fill: 'none', strokeWidth: 7 },
      { type: 'circle', cx: 64, cy: 50, r: 22, fill: 'none', strokeWidth: 7 },
    ],
  },
  {
    id: 'window',
    idea: 'a framed opening, for a studio, a home, architecture or a shopfront',
    shapes: [
      { type: 'rect', x: 16, y: 16, width: 68, height: 68, rx: 6, fill: 'none', strokeWidth: 7 },
      { type: 'rect', x: 36, y: 36, width: 28, height: 28, rx: 2 },
    ],
  },
  {
    id: 'wave',
    idea: 'one wave, for water, wellness, movement or a soft service',
    shapes: [{ type: 'path', d: 'M8 58 C24 36 36 36 50 54 C64 72 76 72 92 46', fill: 'none', strokeWidth: 8 }],
  },
  {
    id: 'compass',
    idea: 'a circle and a cross, for guidance, teaching or finding a way',
    shapes: [
      { type: 'circle', cx: 50, cy: 50, r: 34, fill: 'none', strokeWidth: 7 },
      { type: 'line', x1: 50, y1: 24, x2: 50, y2: 76, strokeWidth: 6 },
      { type: 'line', x1: 24, y1: 50, x2: 76, y2: 50, strokeWidth: 6 },
    ],
  },
  {
    id: 'fold',
    idea: 'two offset blocks, for print, paper, a studio or a structured service',
    shapes: [
      { type: 'rect', x: 14, y: 18, width: 46, height: 46, rx: 4 },
      { type: 'rect', x: 38, y: 36, width: 46, height: 46, rx: 4, fill: 'none', strokeWidth: 7 },
    ],
  },
];

const MARK_IDS = MARKS.map((mark) => mark.id);

const shapesFor = (id) => {
  const mark = MARKS.find((item) => item.id === id);
  return mark ? mark.shapes.map((shape) => ({ ...shape })) : null;
};

const marksForPrompt = () => MARKS.map((mark) => `- ${mark.id}: ${mark.idea}`).join('\n');

module.exports = { MARKS, MARK_IDS, shapesFor, marksForPrompt };
