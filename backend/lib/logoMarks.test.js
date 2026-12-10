const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanLogo } = require('./logoSpec');
const { MARKS } = require('./logoMarks');
const { kitDirection } = require('./brandKit');
const { buildLogoSvg } = require('./logoDraw');

test('a named mark is drawn instead of hand-drawn shapes', () => {
  const logo = cleanLogo({ name: 'North', mark: 'peak', shapes: [{ type: 'circle', cx: 1, cy: 1, r: 1 }] });
  assert.equal(logo.mark, 'peak');
  assert.equal(logo.icon, 'custom');
  assert.equal(logo.shapes[0].type, 'polygon');
});

test('an outline mark keeps its stroke', () => {
  const logo = cleanLogo({ name: 'North', mark: 'ring' });
  assert.equal(logo.shapes[0].fill, 'none');
  assert.ok(logo.shapes[0].strokeWidth >= 1);
  const svg = buildLogoSvg(logo);
  assert.match(svg, /fill="none"/);
  assert.match(svg, /stroke=/);
});

test('every mark survives cleaning and draws', () => {
  for (const mark of MARKS) {
    const logo = cleanLogo({ name: 'North', mark: mark.id });
    assert.equal(logo.shapes.length, mark.shapes.length, mark.id);
    assert.match(buildLogoSvg(logo), /<svg/);
  }
});

test('an invalid gradient is dropped and a valid one is drawn', () => {
  const dropped = cleanLogo({ name: 'North', gradient: { from: 'red', to: '#ffffff', angle: 40 } });
  assert.equal(dropped.gradient, null);
  const kept = cleanLogo({ name: 'North', gradient: { from: '#112233', to: '#abcdef', angle: 90 } });
  assert.deepEqual(kept.gradient, { from: '#112233', to: '#abcdef', angle: 90 });
  assert.match(buildLogoSvg(kept), /linearGradient/);
});

test('a bundled font draws to a PNG', () => {
  const { renderLogoPng } = require('./logoRender');
  const png = renderLogoPng(cleanLogo({ name: 'North', font: 'nunito', icon: 'leaf' }));
  assert.ok(Buffer.isBuffer(png));
  assert.ok(png.length > 100);
});
test('every logo font is kept and drawn', () => {
  const { FONT_KEYS } = require('./logoSpec');
  for (const font of FONT_KEYS) {
    const logo = cleanLogo({ name: 'North', font });
    assert.equal(logo.font, font);
    assert.match(buildLogoSvg(logo), /font-family="/);
  }
});
test('hand-drawn shapes are kept when no mark is chosen', () => {
  const logo = cleanLogo({ name: 'North', icon: 'custom', shapes: [{ type: 'circle', cx: 40, cy: 40, r: 12 }] });
  assert.equal(logo.mark, '');
  assert.equal(logo.shapes.length, 1);
  assert.equal(logo.shapes[0].r, 12);
});

test('the website direction follows the confirmed kit', () => {
  const text = kitDirection({
    personality: ['quiet'],
    voice: 'plain and specific',
    palette: { primary: '#111111', accent: '#225533', background: '#f7f3ea', rationale: 'paper and leaf' },
    motifs: ['a thin rule'],
    avoid: ['neon'],
  });
  assert.match(text, /#225533/);
  assert.match(text, /neon/);
  assert.doesNotMatch(text, /Brutalist|Swiss grid|random/);
});
