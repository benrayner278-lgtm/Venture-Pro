const { getAnthropic } = require('./anthropic');
const { FONT_KEYS } = require('./logoSpec');
const { contrast } = require('./designBrief');
const { logUsage } = require('./usageLog');

const STRATEGY_PROMPT = `You are a brand strategist for small businesses. From the business brief, decide what this brand should feel like before anyone designs it. Be specific to this business. Avoid the obvious choices a template would make.

Respond with only a JSON object, no markdown or code fences:
{
  "positioning": string,              // one sentence: what the business is and why a customer picks it
  "audience": string,                 // who it is for, in plain words
  "personality": [string],            // three or four words, e.g. "warm", "precise", "playful"
  "voice": string,                    // how the copy should sound, one sentence
  "palette": { "primary": "#rrggbb", "accent": "#rrggbb", "background": "#rrggbb", "rationale": string },
  "logoFont": ${FONT_KEYS.map((key) => `"${key}"`).join(' | ')},   // see the font guide below
  "logoIdea": string,                 // one memorable visual idea for the logo, tied to the business
  "motifs": [string],                 // two or three visual motifs for the website
  "avoid": [string]                   // two or three things this brand should not look like
}
Palette rules: text colour (primary) must read clearly on the background, with a contrast ratio of at least 4.5 to 1. The accent is for the logo mark and highlights.
Font guide, so the logo font is chosen for this business and not by habit:
- inter: neutral, modern sans; tech, software, clinics, professional services
- montserrat: wide, confident sans; fitness, sport, friendly brands with presence
- poppins: rounded geometric sans; warm, approachable, youthful, kids
- space: quirky grotesk with character; creative, independent, tech-led
- oswald: tall condensed sans; trades, garages, bold industrial or sporting names
- bebas: tall all-caps display; loud, short names, strong signage feel
- playfair: high-contrast serif; elegant, romantic, heritage, premium
- dmserif: sturdy display serif; artisan, food, family, traditional craft
Choose the font whose character matches the personality. Do not reach for the serif fonts unless the personality calls for them.`;

const HEX = /^#[0-9a-fA-F]{6}$/;
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const list = (value, max, size) => (Array.isArray(value) ? value.map((item) => clip(item, size)).filter(Boolean).slice(0, max) : []);

// Keeps only usable values, and falls back to a safe palette where the colours do not pass the contrast check.
const cleanKit = (raw) => {
  const palette = raw?.palette || {};
  const background = HEX.test(palette.background) ? palette.background : '#ffffff';
  const primary = HEX.test(palette.primary) && contrast(palette.primary, background) >= 4.5 ? palette.primary : '#111111';
  const accent = HEX.test(palette.accent) ? palette.accent : '#2563eb';
  return {
    positioning: clip(raw?.positioning, 300),
    audience: clip(raw?.audience, 300),
    personality: list(raw?.personality, 4, 30),
    voice: clip(raw?.voice, 300),
    palette: { primary, accent, background, rationale: clip(palette.rationale, 300) },
    logoFont: FONT_KEYS.includes(raw?.logoFont) ? raw.logoFont : 'inter',
    logoIdea: clip(raw?.logoIdea, 300),
    motifs: list(raw?.motifs, 3, 80),
    avoid: list(raw?.avoid, 3, 120),
  };
};

const parseKitJson = (text) => {
  const trimmed = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('Brand kit was not JSON');
    return JSON.parse(trimmed.slice(start, end + 1));
  }
};

const askForKit = async (briefText) => {
  const response = await getAnthropic().messages.create({
    model: 'claude-sonnet-5-5',
    max_tokens: 2500,
    system: STRATEGY_PROMPT,
    messages: [{ role: 'user', content: briefText }],
  });
  logUsage('brand kit', response);
  if (response.stop_reason === 'max_tokens') throw new Error('Brand kit was cut off');
  const text = response.content.find((block) => block.type === 'text')?.text || '';
  return cleanKit(parseKitJson(text));
};

// Writes the brand kit for a business. One retry, then the caller can use a plain fallback.
const createBrandKit = async (briefText) => {
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await askForKit(briefText);
    } catch (error) {
      lastError = error;
      console.error('Brand kit error:', error.status || '', error.message);
    }
  }
  console.error('Brand kit failed after retry:', lastError?.message);
  return null;
};

// A readable kit from the brief itself, used when the model cannot be reached.
const fallbackKit = (fields) =>
  cleanKit({
    positioning: `${fields.businessName}: ${fields.features}`.slice(0, 300),
    audience: fields.audience || 'The people named in the brief',
    personality: ['clear', 'specific'],
    voice: 'Plain and specific to this business.',
    palette: { primary: '#1c1917', accent: '#1f4b3a', background: '#f7f4ef', rationale: 'A calm starting point. You can change it.' },
    logoFont: 'inter',
    logoIdea: 'A simple mark beside the business name.',
    motifs: ['a thin rule'],
    avoid: ['a generic startup template'],
  });

// The kit as plain text for a prompt.
const kitForPrompt = (kit) => {
  if (!kit) return 'No brand kit was written for this business.';
  return `Positioning: ${kit.positioning}
Audience: ${kit.audience}
Personality: ${kit.personality.join(', ')}
Voice: ${kit.voice}
Palette: text ${kit.palette.primary}, accent ${kit.palette.accent}, background ${kit.palette.background}. ${kit.palette.rationale}
Logo font: ${kit.logoFont}
Logo idea: ${kit.logoIdea}
Website motifs: ${kit.motifs.join('; ')}
Avoid: ${kit.avoid.join('; ')}`;
};

// The design instruction for a new website. The kit decides the look. A random style does not.
const kitDirection = (kit) => {
  if (!kit) {
    return 'No brand kit was confirmed. Design a calm page from the brief: a background that suits the trade, dark or light text that reads on it, one restrained accent, and only the sections this business needs.';
  }
  const personality = Array.isArray(kit.personality) ? kit.personality.join(', ') : '';
  const motifs = Array.isArray(kit.motifs) ? kit.motifs.join('; ') : '';
  const avoid = Array.isArray(kit.avoid) ? kit.avoid.join('; ') : '';
  const palette = kit.palette || {};
  return `The owner confirmed this brand kit. Design the website from it. Do not apply a style from another industry, and do not invent a different palette.
Personality: ${personality}
Voice: ${kit.voice || ''}
Start from these colours: text ${palette.primary || ''}, accent ${palette.accent || ''}, background ${palette.background || ''}. ${palette.rationale || ''}
Use these motifs sparingly, as small details: ${motifs}
Do not let the site look like: ${avoid}
Page structure follows the business. Include a hero and one clear next step. Add another section only when the brief gives you something real to put in it. Skip prices unless prices were given. Skip a gallery unless the brief asks to show work. Skip a list of questions unless the brief raises some. A short page is better than a padded one.`;
};

module.exports = { createBrandKit, kitForPrompt, cleanKit, kitDirection, fallbackKit };
