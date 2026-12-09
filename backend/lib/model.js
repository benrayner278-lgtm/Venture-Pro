// One model id for every assistant call. AI_MODEL overrides it without a code change.
const AI_MODEL = process.env.AI_MODEL || 'claude-sonnet-5-5';

const modelLooksRight = /^claude-[a-z0-9.-]+$/.test(AI_MODEL);

module.exports = { AI_MODEL, modelLooksRight };
