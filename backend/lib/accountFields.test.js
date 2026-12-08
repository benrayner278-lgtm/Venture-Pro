const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanName, cleanEmail, passwordError, passwordsMatch } = require('./accountFields');

test('a blank name is refused', () => {
  assert.equal(cleanName('   ', { required: true }).error, 'Please enter your name.');
  assert.equal(cleanName('<b>Ada</b>').error, 'Please enter your name without < or >.');
  assert.equal(cleanName('  Ada Lovelace  ').name, 'Ada Lovelace');
});

test('a malformed email is refused', () => {
  assert.ok(cleanEmail('abc@x').error);
  assert.ok(cleanEmail('<script>@x.com').error);
  assert.equal(cleanEmail(' Ada@Example.com ').email, 'ada@example.com');
});

test('common and blank passwords are refused', () => {
  assert.match(passwordError('12345678'), /common/);
  assert.match(passwordError('        '), /spaces/);
  assert.equal(passwordError('correct-horse-battery'), '');
  assert.equal(passwordsMatch('abcdefgh', 'abcdefg'), false);
});
