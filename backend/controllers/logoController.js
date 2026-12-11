const { CREDIT_COST, grantPlanCredits, spendAiCredits, refundAiCredits } = require('../lib/credits');
const { cleanLogo } = require('../lib/logoSpec');
const { designLogo, designConcepts } = require('../lib/logoDesign');
const { openBuild } = require('../lib/builderMemory');
const prisma = require('../lib/prisma');

const generateLogo = async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const current = req.body?.current && typeof req.body.current === 'object' ? req.body.current : null;
    const instruction = typeof req.body?.instruction === 'string' ? req.body.instruction.trim() : '';
    const buildId = typeof req.body?.buildId === 'string' ? req.body.buildId : undefined;
    const websiteBuildId = typeof req.body?.websiteBuildId === 'string' ? req.body.websiteBuildId : undefined;

    if (description.length > 600 || instruction.length > 400) {
      return res.status(400).json({ error: 'Please keep your description and changes under 600 and 400 characters' });
    }
    if (name.length < 1 || name.length > 60) {
      return res.status(400).json({ error: 'Enter the business name, up to 60 characters' });
    }
    // A new logo needs a description. A change needs the current logo or an existing build.
    const isChange = Boolean(instruction) && Boolean(current || buildId);
    if (!isChange && description.length < 5) {
      return res.status(400).json({ error: 'Describe your business in a sentence or two' });
    }

    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.logo);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    let result;
    try {
      result = await designLogo({ userId: req.userId, name, description, current, instruction, buildId, websiteBuildId });
    } catch (error) {
      await refundAiCredits(req.userId, CREDIT_COST.logo, charged.fromPurchased || 0);
      throw error;
    }
    res.json(result);
  } catch (error) {
    // Only our own errors pass through. An AI error (such as a rejected API key, which is also a 401) must not look like a login problem.
    if (error.expose) return res.status(error.status).json({ error: error.message });
    console.error('Generate logo error:', error.status || '', error.message);
    const down = error.status >= 500 || error.status === 401 || error.status === 429 || /not set|overloaded|timeout/i.test(error.message || '');
    res.status(down ? 503 : 500).json({ error: down ? 'The AI service is not available right now.' : 'Could not create the logo. Please try again.' });
  }
};

// Three concepts, each charged as its own logo. A concept that fails is refunded. The ones that succeed are returned.
const generateConcepts = async (req, res) => {
  try {
    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    if (name.length < 1 || name.length > 60) return res.status(400).json({ error: 'Enter the business name, up to 60 characters' });
    if (description.length < 5 || description.length > 600) return res.status(400).json({ error: 'Describe your business in a sentence or two' });
    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);

    const paid = [];
    for (let index = 0; index < 3; index += 1) {
      const charged = await spendAiCredits(req.userId, CREDIT_COST.logo);
      if (!charged.ok) {
        if (paid.length === 0) return res.status(charged.status).json({ error: charged.error });
        break;
      }
      paid.push(charged.fromPurchased || 0);
    }
    const bought = paid.reduce((sum, amount) => sum + amount, 0);
    let batch;
    try {
      batch = await designConcepts({ name, description, count: paid.length, userId: req.userId, websiteBuildId: req.body?.websiteBuildId });
    } catch (error) {
      await refundAiCredits(req.userId, paid.length * CREDIT_COST.logo, bought);
      throw error;
    }
    const made = Array.isArray(batch.concepts) ? batch.concepts : [];
    const missing = paid.length - made.length;
    if (missing > 0) await refundAiCredits(req.userId, missing * CREDIT_COST.logo, Math.min(bought, missing * CREDIT_COST.logo));
    if (made.length === 0) return res.status(503).json({ error: 'The logo could not be designed. Nothing was saved.' });
    res.json({ concepts: made.slice(0, paid.length).map((item) => ({ logo: cleanLogo({ ...item.logo, name }), reply: item.reply })) });
  } catch (error) {
    if (error.expose) return res.status(error.status).json({ error: error.message });
    console.error('Logo concepts error:', error.status || '', error.message);
    const down = error.status >= 500 || error.status === 401 || error.status === 429 || /not set|overloaded|timeout/i.test(error.message || '');
    res.status(down ? 503 : 500).json({ error: down ? 'The AI service is not available right now.' : 'Could not create the concepts. Please try again.' });
  }
};

// The user's most recent logo, so the builder can pick up where they left off.
const getLogoDraft = async (req, res) => {
  try {
    const build = await prisma.builderProject.findFirst({
      where: { userId: req.userId, kind: 'logo' },
      orderBy: { updatedAt: 'desc' },
    });
    if (!build) return res.json({ buildId: null, logo: null });
    res.json({ buildId: build.id, logo: cleanLogo(build.state) });
  } catch (error) {
    console.error('Get logo draft error:', error);
    res.status(500).json({ error: 'Could not load your logo' });
  }
};

// Saves the logo as the user edits it, so leaving the page does not lose it. Only the logo is stored here.
const saveLogoDraft = async (req, res) => {
  try {
    const logo = req.body?.logo;
    if (!logo || typeof logo !== 'object' || Array.isArray(logo)) return res.status(400).json({ error: 'Send the logo to save' });
    const buildId = typeof req.body?.buildId === 'string' ? req.body.buildId : undefined;
    const build = await openBuild({ userId: req.userId, kind: 'logo', buildId, state: cleanLogo(logo) });
    res.json({ buildId: build.id });
  } catch (error) {
    if (error.expose) return res.status(error.status).json({ error: error.message });
    console.error('Save logo draft error:', error);
    res.status(500).json({ error: 'Could not save your logo' });
  }
};

module.exports = { generateLogo, generateConcepts, getLogoDraft, saveLogoDraft };
