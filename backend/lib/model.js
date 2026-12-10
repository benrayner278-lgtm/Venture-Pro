// The model every builder call uses. Override with AI_MODEL once the exact id is confirmed for the account.
const AI_MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';
// Proofreading, look choice and plain assistant chat. Unset means those jobs use AI_MODEL too.
const AI_MODEL_LIGHT = process.env.AI_MODEL_LIGHT || AI_MODEL;
const modelLooksRight = [AI_MODEL, AI_MODEL_LIGHT].every((id) => /^claude-[a-z0-9.-]+$/.test(id));

module.exports = { AI_MODEL, AI_MODEL_LIGHT, modelLooksRight };
