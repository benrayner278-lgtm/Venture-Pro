// Chooses three looks from the preset bank for a business. The owner picks one, and the generator then uses its colours.
// The AI only chooses from the bank. Any id it invents is dropped, and a keyword match fills the gap if the AI fails.
const { PRESETS } = require('./designPresets');
const { getAnthropic } = require('./anthropic');
const { logUsage } = require('./usageLog');
const { contrast } = require('./designBrief');

const PRESET_PICKS = 2;
const HEX = /^#[0-9a-fA-F]{6}$/;
const COLOURS = ['bg', 'surface', 'text', 'muted', 'accent', 'accentText', 'border'];
const WORD = /[a-z]{4,}/g;

const LOOK_PROMPT = `You choose website looks for a small business. You are given a list of looks. Each has an id, the kind of business it suits, and its mood.
Return ONLY JSON, with no other text:
{"picks":[{"id":"...","reason":"one short plain British English sentence"},{"id":"...","reason":"..."}],"custom":{"name":"two or three words","description":"one sentence","reason":"one sentence","bg":"#rrggbb","surface":"#rrggbb","text":"#rrggbb","muted":"#rrggbb","accent":"#rrggbb","accentText":"#rrggbb","border":"#rrggbb"}}
Pick exactly ${PRESET_PICKS} different ids from the list. Do not invent ids. Also invent one custom look for this business: a name, a one-line description, and its own hex colours. Text on the background must be at least 4.5 to 1, and accent text on the accent at least 3 to 1. Choose for the audience and the feel of the business, not only its type. Put the best preset first.`;

const publicLook = (look, reason) => ({
  id: look.id,
  name: look.name,
  description: look.description,
  reason,
  bg: look.bg,
  surface: look.surface,
  text: look.text,
  accent: look.accent,
  accentText: look.accentText,
});

// Scores each look by how many words of the brief appear in its suits and mood. Used when the AI cannot answer.
const keywordPicks = (brief) => {
  const words = new Set((String(brief || '').toLowerCase().match(WORD) || []));
  return PRESETS
    .map((look) => ({ look, score: (`${look.suits} ${look.mood} ${look.description}`.toLowerCase().match(WORD) || []).filter((w) => words.has(w)).length }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ look }) => publicLook(look, `Suits businesses like yours: ${look.suits.toLowerCase()}.`));
};

// Two presets, plus one custom look when its colours are readable.
const customLook = (raw) => {
  if (!raw || typeof raw !== 'object') return null;
  if (!COLOURS.every((key) => HEX.test(raw[key]))) return null;
  if (contrast(raw.text, raw.bg) < 4.5 || contrast(raw.accentText, raw.accent) < 3) return null;
  const name = String(raw.name || 'Made for you').trim().slice(0, 40) || 'Made for you';
  const description = String(raw.description || 'Colours chosen for this business.').trim().slice(0, 160);
  return {
    id: 'custom',
    custom: true,
    name,
    description,
    reason: String(raw.reason || description).slice(0, 200),
    suits: 'this particular business',
    mood: description,
    bg: raw.bg,
    surface: raw.surface,
    text: raw.text,
    muted: raw.muted,
    accent: raw.accent,
    accentText: raw.accentText,
    border: raw.border,
  };
};

// A preset id, or the custom colours the owner picked. Anything that fails the contrast check is ignored.
const resolveLook = (value) => {
  if (typeof value === 'string') return findLook(value);
  if (!value || typeof value !== 'object') return null;
  if (value.custom || value.id === 'custom') return customLook(value);
  return typeof value.id === 'string' ? findLook(value.id) : null;
};

// Two presets plus one custom look. If the custom colours fail, the third preset is used instead.
const shortlistLooks = async ({ brief }) => {
  let picks = [];
  let invented = null;
  try {
    const list = PRESETS.map((look) => `${look.id}: ${look.name}. Suits: ${look.suits}. Mood: ${look.mood}.`).join('\n');
    const response = await getAnthropic().messages.create({
      model: require('./model').AI_MODEL_LIGHT,
      max_tokens: 900,
      system: LOOK_PROMPT,
      messages: [{ role: 'user', content: `Business:\n${brief}\n\nLooks:\n${list}` }],
    });
    logUsage('website looks', response);
    const raw = response.content.find((block) => block.type === 'text')?.text || '';
    const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    const parsed = JSON.parse(cleaned);
    picks = Array.isArray(parsed?.picks) ? [] : [];
    const seen = new Set();
    for (const pick of parsed?.picks || []) {
      const look = PRESETS.find((item) => item.id === pick?.id);
      if (!look || seen.has(look.id)) continue;
      seen.add(look.id);
      picks.push(publicLook(look, String(pick.reason || '').slice(0, 200)));
    }
    picks = picks.slice(0, PRESET_PICKS);
    invented = customLook(parsed?.custom);
  } catch (error) {
    console.error('Look shortlist fell back to keywords:', error.message);
  }
  const have = new Set(picks.map((pick) => pick.id));
  for (const pick of keywordPicks(brief)) {
    if (picks.length >= (invented ? PRESET_PICKS : 3)) break;
    if (!have.has(pick.id)) {
      picks.push(pick);
      have.add(pick.id);
    }
  }
  return invented ? [...picks.slice(0, PRESET_PICKS), invented] : picks.slice(0, 3);
};

// The instructions the generator gets for a look the owner chose. It uses these colours and feel exactly.
const lookDirection = (look) => `The owner chose the look "${look.name}": ${look.description}. It suits ${(look.suits || 'this business').toLowerCase()}. Mood: ${look.mood || look.description}.
Use these colours exactly as the design palette:
background ${look.bg}, surface ${look.surface}, text ${look.text}, muted ${look.muted}, accent ${look.accent}, accent text ${look.accentText}, border ${look.border || look.muted}.
`;

const findLook = (id) => PRESETS.find((look) => look.id === id) || null;

module.exports = { shortlistLooks, lookDirection, findLook, resolveLook, customLook };
