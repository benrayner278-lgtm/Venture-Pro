const test = require('node:test');
const assert = require('node:assert/strict');
const { kitFromOwnedBuild, logoWasDrawn, varietyNote } = require('./kitMatch');
const { callModel, AI_BUSY } = require('./anthropic');
const { extraCredits, toolChargeDecision } = require('./assistant');
const { CREDIT_COST } = require('./credits');
const { sanitizeCss } = require('./pageSanitizer');
const { placeSavedLogo } = require('./pageRenderer');
const { modelTotals } = require('./analytics');
const { fitPhoto, MAX_WIDTH } = require('./imageFit');

const bakeryKit = { palette: { primary: '#8c4a2f' } };
const bakeryLogo = {
  userId: 'owner',
  kind: 'logo',
  state: { name: 'Bristol Bakehouse' },
  brief: { kit: bakeryKit },
};

test('a new build for a different business does not reuse the last logo kit', () => {
  assert.equal(kitFromOwnedBuild(bakeryLogo, { userId: 'owner', kind: 'logo', expectedName: 'Leeds Paws' }), null);
  assert.equal(kitFromOwnedBuild(bakeryLogo, { userId: 'someone-else', kind: 'logo', expectedName: 'Bristol Bakehouse' }), null);
});

test('a logo for the same business reuses the kit when the build id belongs to the owner', () => {
  const website = {
    userId: 'owner',
    kind: 'website',
    brief: { businessName: 'Leeds Paws', kit: { palette: { primary: '#1d4e89' } } },
  };
  const kit = kitFromOwnedBuild(website, { userId: 'owner', kind: 'website', expectedName: ' leeds paws ' });
  assert.equal(kit.palette.primary, '#1d4e89');
  assert.equal(kitFromOwnedBuild(bakeryLogo, { userId: 'owner', kind: 'logo', expectedName: 'Bristol Bakehouse' }).palette.primary, '#8c4a2f');
});

test('a failed generation leaves the previous draft unchanged', () => {
  const previous = { name: 'Bristol Bakehouse', mark: 'loaf', shapes: [] };
  const failed = { name: 'Bristol Bakehouse', icon: 'circle', shapes: [] };
  const kept = logoWasDrawn(failed, []) ? failed : previous;
  assert.deepEqual(kept, previous);
  assert.equal(logoWasDrawn({ mark: 'paw', shapes: [] }, []), true);
  assert.equal(logoWasDrawn(failed, ['update_logo']), true);
});

test('a provider failure is retried once and then reported as busy', async () => {
  let calls = 0;
  const ok = await callModel(() => {
    calls += 1;
    if (calls === 1) throw Object.assign(new Error('overloaded'), { status: 529 });
    return 'ready';
  }, { wait: 0 });
  assert.equal(ok, 'ready');
  assert.equal(calls, 2);

  await assert.rejects(
    () => callModel(() => { throw Object.assign(new Error('down'), { status: 503 }); }, { wait: 0 }),
    (error) => error.status === 503 && error.message === AI_BUSY,
  );

  let networkCalls = 0;
  await assert.rejects(
    () => callModel(() => {
      networkCalls += 1;
      throw Object.assign(new Error('fetch failed'), { code: 'ECONNRESET' });
    }, { wait: 0 }),
    (error) => error.message === AI_BUSY,
  );
  assert.equal(networkCalls, 1);
});

test('a site change and a logo change pay the full action price, or stop when credits are short', () => {
  assert.equal(CREDIT_COST.chat + extraCredits('propose_site_change'), CREDIT_COST.websiteChange);
  assert.equal(CREDIT_COST.chat + extraCredits('change_logo'), CREDIT_COST.logo);

  const short = toolChargeDecision({ ok: false, name: 'propose_site_change' });
  assert.equal(short.generate, false);
  assert.match(short.reply, /12 credits/);

  const failed = toolChargeDecision({ ok: true, name: 'change_logo', failed: true });
  assert.equal(failed.refund, extraCredits('change_logo'));
  const kept = toolChargeDecision({ ok: true, name: 'propose_site_change', failed: false });
  assert.equal(kept.refund, 0);
});

test('a new page is told to differ from the last two builds', () => {
  const note = varietyNote([
    { state: { sections: [{ layout: 'centred' }], design: { palette: { bg: '#fff8e7', accent: '#c47b2b' } } } },
    { state: { palette: { bg: '#111111', accent: '#e8ff47' } } },
  ]);
  assert.match(note, /clearly different layout/);
  assert.match(note, /#fff8e7/);
  assert.match(note, /#111111/);
  assert.equal(varietyNote([]), '');
});

test('an unknown font is replaced and a known font is kept', () => {
  const css = sanitizeCss('p{font-family: Comic Sans, fantasy}h1{font-family: Papyrus}body{font-family: Inter, system-ui, sans-serif}');
  assert.match(css, /p\{font-family: var\(--font-body\)\}/);
  assert.match(css, /h1\{font-family: var\(--font-heading\)\}/);
  assert.match(css, /font-family: Inter, system-ui, sans-serif/);
});

test('the saved logo replaces a drawn icon when the business name matches', () => {
  const html = '<header><svg><circle cx="1" cy="1" r="1"></circle></svg><span>Leeds Paws</span></header>';
  const same = placeSavedLogo(html, { name: 'Leeds Paws', mark: '', icon: 'circle' }, 'Leeds Paws');
  assert.match(same, /class="brand-logo"/);
  assert.doesNotMatch(same, /<svg/);
  const other = placeSavedLogo(html, { name: 'Bristol Bakehouse' }, 'Leeds Paws');
  assert.match(other, /<svg/);
});

test('the analytics workbook can total calls by model', () => {
  const rows = modelTotals([
    { model: 'claude-haiku-5-5', action: 'assistant', inputTokens: 10, outputTokens: 4 },
    { model: 'claude-haiku-5-5', action: 'assistant', inputTokens: 5, outputTokens: 2 },
    { model: 'claude-sonnet-5-5', action: 'website create attempt 1', inputTokens: 100, outputTokens: 80 },
  ]);
  const light = rows.find((row) => row.model === 'claude-haiku-5-5');
  assert.equal(light.calls, 2);
  assert.equal(light.inputTokens, 15);
});

test('a wide photo is stored as WebP no wider than 1600 pixels', async () => {
  const sharp = require('sharp');
  const source = await sharp({ create: { width: 2400, height: 800, channels: 3, background: '#336699' } }).png().toBuffer();
  const url = await fitPhoto(source);
  assert.match(url, /^data:image\/webp;base64,/);
  const meta = await sharp(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64')).metadata();
  assert.equal(meta.format, 'webp');
  assert.ok(meta.width <= MAX_WIDTH);
});
