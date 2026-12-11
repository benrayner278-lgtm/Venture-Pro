const test = require('node:test');
const assert = require('node:assert/strict');
const { cleanName, cleanEmail, cleanPhone, passwordError, passwordsMatch, cleanAttribution } = require('./accountFields');
const { sanitizeCss } = require('./pageSanitizer');

test('a blank name is refused', () => {
  assert.equal(cleanName('   ', { required: true }).error, 'Please enter your name.');
  assert.equal(cleanName('<b>Ada</b>').error, 'Please enter your name without < or >.');
  assert.equal(cleanName('  Ada Lovelace  ').name, 'Ada Lovelace');
});

test('a malformed email is refused', () => {
  assert.ok(cleanEmail('abc@x').error);
  assert.ok(cleanEmail('<script>@x.com').error);
  assert.ok(cleanEmail('a..b@example..com').error);
  assert.ok(cleanEmail('.a@example.com').error);
  assert.equal(cleanEmail(' Ada@Example.com ').email, 'ada@example.com');
  assert.equal(cleanEmail('b6ghjcnn+vp1@mail.grokbot.com').email, 'b6ghjcnn+vp1@mail.grokbot.com');
});

test('invisible names and weak phone numbers are refused', () => {
  assert.ok(cleanName('\u200b\u200b\u200b', { required: true }).error);
  assert.equal(cleanName('QA\u0000Tester').name, 'QATester');
  assert.ok(cleanPhone('-------').error);
  assert.ok(cleanPhone('+++++++').error);
  assert.equal(cleanPhone('0117 496 0000').phone, '0117 496 0000');
  assert.equal(sanitizeCss('.a > .b { content: "\\201C" }'), '.a > .b { content: "\\201C" }');
  assert.equal(sanitizeCss('a < b'), 'a  b');
  const motion = '@keyframes rise { from { transform: translateY(8px); } } .a { animation: rise 1s; transition: transform .2s; background: linear-gradient(#111,#222), radial-gradient(#333,#444); mix-blend-mode: multiply; clip-path: circle(40%); backdrop-filter: blur(4px); }';
  assert.equal(sanitizeCss(motion), motion);
  assert.equal(sanitizeCss('@import "https://evil"; background: url(https://evil)'), ' background: none');
});

test('common and blank passwords are refused', () => {
  assert.match(passwordError('12345678'), /common/);
  assert.match(passwordError('        '), /spaces/);
  assert.equal(passwordError('correct-horse-battery'), '');
  assert.equal(passwordsMatch('abcdefgh', 'abcdefg'), false);
});

test('sign-up attribution keeps short text tags and drops anything else', () => {
  assert.deepEqual(
    cleanAttribution({ ref: ' insta ', utmSource: 'instagram', utmMedium: 'social', utmCampaign: 'launch', utmContent: 'mum_bio', extra: 'x' }),
    { signupRef: 'insta', utmSource: 'instagram', utmMedium: 'social', utmCampaign: 'launch', utmContent: 'mum_bio' },
  );
  assert.deepEqual(cleanAttribution({ ref: 123, utmSource: { a: 1 }, utmMedium: '   ' }), {});
  assert.deepEqual(cleanAttribution(['insta']), {});
  assert.equal(cleanAttribution({ utmCampaign: '<b>x</b>' }).utmCampaign, 'bx/b');
  assert.equal(cleanAttribution({ ref: 'a'.repeat(500) }).signupRef.length, 100);
});
