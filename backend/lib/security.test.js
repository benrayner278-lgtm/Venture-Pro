const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { sectionsError, cleanContact, contactProblem } = require('./siteContent');
const { delaySeconds } = require('./loginFailures');
const { sanitizeCss } = require('./pageSanitizer');
const { madeWithHtml } = require('./pageRenderer');
const { repairColour, sanitizeDesign, contrast } = require('./designBrief');
const { cleanKit } = require('./brandKit');
const { dailyCapFor, DAILY_AI_CAP } = require('./credits');
const { abusiveTitle } = require('../controllers/enquiryController');

test('a site with sections set to text is refused and nothing would be saved', () => {
  assert.equal(sectionsError({ sections: 'x' }), 'A site needs between 1 and 30 sections');
  assert.equal(sectionsError({ format: 'page' }), '');
});

test('an unusable phone is blanked and angle brackets in the address are refused', () => {
  assert.equal(cleanContact({ phone: 'abc', email: 'owner@example.com', address: '1 High Street', hours: '9 to 5' }).phone, '');
  assert.equal(contactProblem({ address: '1 <script> Street', hours: '9 to 5' }), 'Address and hours cannot contain < or >');
});

test('login delay grows after five failures and stays a short cooldown', () => {
  assert.equal(delaySeconds(4), 0);
  assert.equal(delaySeconds(5), 1);
  assert.equal(delaySeconds(8), 8);
  assert.equal(delaySeconds(20), 15);
});

test('a low-contrast colour is repaired instead of thrown away', () => {
  const palette = {
    bg: '#ffffff',
    surface: '#f4f4f5',
    text: '#eeeeee',
    muted: '#71717a',
    accent: '#2563eb',
    accentText: '#ffffff',
    border: '#e4e4e7',
  };
  const cleaned = sanitizeDesign({ palette });
  assert.ok(cleaned?.palette);
  assert.ok(contrast(cleaned.palette.text, cleaned.palette.bg) >= 4.5);
  assert.notEqual(cleaned.palette.text, '#eeeeee');
  const repaired = repairColour('#eeeeee', '#ffffff', 4.5);
  assert.equal(cleaned.palette.text, repaired);
});

test('a valid brand colour that fails contrast is darkened, not replaced with the fallback', () => {
  const kit = cleanKit({ palette: { primary: '#dddddd', accent: '#2563eb', background: '#ffffff' } });
  assert.notEqual(kit.palette.primary, '#111111');
  assert.ok(contrast(kit.palette.primary, '#ffffff') >= 4.5);
});

test('bought credits raise the free daily cap to the Starter cap', () => {
  assert.equal(dailyCapFor({ plan: 'free', subscriptionStatus: 'inactive', purchasedCredits: 0 }), DAILY_AI_CAP.free);
  assert.equal(dailyCapFor({ plan: 'free', subscriptionStatus: 'inactive', purchasedCredits: 10 }), DAILY_AI_CAP.lite);
});

test('css cannot hide the badge or smuggle a url through an escape or image-set', () => {
  const css = sanitizeCss('#vp-made-with{opacity:0}.made-with{visibility:hidden}a[href*="venture-pro"]{display:none}p{background:image-set(url(https://evil.test/a) 1x)}b{background:\\75 rl(https://evil.test/b)}');
  assert.doesNotMatch(css, /vp-made-with|made-with|venture-pro/);
  assert.doesNotMatch(css, /image-set/i);
  assert.doesNotMatch(css, /url\(/i);
  const html = madeWithHtml('abcd1234');
  assert.match(html, /id="vp-made-with"/);
  assert.match(html, /display:block!important/);
  assert.match(html, /href="https:\/\/www\.venture-pro\.io\/signup\?ref=abcd1234"/);
});

test('a gallery title with a link or a sales domain is refused', () => {
  assert.equal(abusiveTitle('Northshore Bakery'), false);
  assert.equal(abusiveTitle('Visit https://spam.example'), true);
  assert.equal(abusiveTitle('cheap.biz at bit.ly/deal'), true);
  assert.equal(abusiveTitle('Hello <a href>'), true);
});

test('a site change and a logo change stay on the main model when a light model is set', () => {
  const script = `
    process.env.AI_MODEL = 'claude-sonnet-5-5';
    process.env.AI_MODEL_LIGHT = 'claude-haiku-5-5';
    const { toolModel } = require('./assistant');
    const site = toolModel('propose_site_change');
    const logo = toolModel('change_logo');
    const chat = toolModel('list_sites');
    if (site !== 'claude-sonnet-5-5' || logo !== 'claude-sonnet-5-5' || chat !== 'claude-haiku-5-5') {
      console.error(JSON.stringify({ site, logo, chat }));
      process.exit(1);
    }
  `;
  const result = spawnSync(process.execPath, ['-e', script], { cwd: __dirname, encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr || result.stdout);
});
