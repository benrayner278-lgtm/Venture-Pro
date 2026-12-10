const test = require('node:test');
const assert = require('node:assert/strict');
const { customLook, resolveLook, lookDirection } = require('./lookPicker');

const readable = {
  name: 'Harbour',
  description: 'Deep water and a warm light.',
  bg: '#102033',
  surface: '#183049',
  text: '#f4f1ea',
  muted: '#c5d0dc',
  accent: '#e2b15a',
  accentText: '#1a1408',
  border: '#2a4460',
};

test('a readable custom look is kept and a weak one is dropped', () => {
  const kept = customLook(readable);
  assert.equal(kept.id, 'custom');
  assert.match(lookDirection(kept), /#e2b15a/);
  assert.equal(customLook({ ...readable, text: '#102033' }), null);
  assert.equal(resolveLook(kept).name, 'Harbour');
  assert.equal(resolveLook('not-a-look'), null);
});
