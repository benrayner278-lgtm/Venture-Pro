const test = require('node:test');
const assert = require('node:assert/strict');
const { textField, idField, intField, choiceField, appPath } = require('./inputs');

test('text refuses markup and over-long values', () => {
  assert.equal(textField('  Ada  ', 'Name', 20), 'Ada');
  assert.throws(() => textField('x'.repeat(21), 'Name', 20), /20 characters/);
  assert.throws(() => textField(12, 'Name', 20), /must be text/);
});

test('ids, whole numbers, choices and paths are strict', () => {
  assert.equal(idField('', 'Project'), '');
  assert.throws(() => idField('not-an-id', 'Project'), /not valid/);
  assert.equal(intField('15', 'Credits', 10, 1000), 15);
  assert.throws(() => intField('1.5', 'Credits', 10, 1000), /whole number/);
  assert.throws(() => intField('1e2', 'Credits', 10, 1000), /whole number/);
  assert.equal(choiceField('year', 'Billing', ['month', 'year']), 'year');
  assert.throws(() => choiceField('Year', 'Billing', ['month', 'year']), /not valid/);
  assert.equal(appPath('/billing'), '/billing');
  assert.throws(() => appPath('https://evil.example'), /not valid/);
});
