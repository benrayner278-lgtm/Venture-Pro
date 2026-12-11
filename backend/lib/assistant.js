// The account assistant. It can read the owner's sites and propose changes to them. It cannot change a site itself:
// a proposal is saved, and the owner approves it before it goes live (see controllers/assistantController.js).
// It can change the owner's logo draft directly, because the draft is private until it is used on a site.
const prisma = require('./prisma');
const { getAnthropic, AI_BUSY } = require('./anthropic');
const { WEBSITE_EDIT_TOOLS, applyWebsiteTool } = require('./websiteEdits');
const { runToolLoop } = require('./agentLoop');
const { revisePage } = require('./pageGenerator');
const { fillStockPhotos } = require('./stockPhotos');
const { cleanLogo } = require('./logoSpec');
const { designLogo, latestLogoBuild } = require('./logoDesign');

const { logUsage } = require('./usageLog');
const { AI_MODEL, AI_MODEL_LIGHT } = require('./model');
const { PLANS } = require('./plans');
const { CREDIT_COST, CREDIT_PACKS, spendAiCredits, refundAiCredits } = require('./credits');

// Plain chat uses the light model. Writing a site or logo change uses the main model.
const toolModel = (name) => (name === 'propose_site_change' || name === 'change_logo' ? AI_MODEL : AI_MODEL_LIGHT);

const toolPrice = (name) => (name === 'change_logo' ? CREDIT_COST.logo : CREDIT_COST.websiteChange);
const extraCredits = (name) => toolPrice(name) - CREDIT_COST.chat;

// Chat already costs 1 credit. A site or logo change pays the rest of that action's price before any writing starts.
const toolChargeDecision = ({ ok, name, failed = false }) => {
  const price = toolPrice(name);
  const extra = extraCredits(name);
  if (!ok) return { generate: false, refund: 0, reply: `This needs ${price} credits. You do not have enough, so nothing was generated.` };
  if (failed) return { generate: true, refund: extra, reply: null };
  return { generate: true, refund: 0, reply: null };
};

const changeFailed = (name, result) => name === 'propose_site_change' && /No change was made/i.test(String(result || ''));

const planFacts = () => {
  const plans = Object.values(PLANS).map((plan) => `${plan.name}: £${(plan.price / 100).toFixed(2)} a month, or £${((plan.price * 10) / 100).toFixed(2)} a year (two months free), ${plan.monthlyCredits} credits, up to ${plan.sites} live site${plan.sites === 1 ? '' : 's'}.`).join(' ');
  const packs = CREDIT_PACKS.map((pack) => `${pack.credits} credits for £${(pack.amountPence / 100).toFixed(2)}${pack.popular ? ' (most popular)' : ''}${pack.best ? ' (best value)' : ''}`).join('; ');
  return `Plan facts, taken from the product. Use these figures and do not invent others. ${plans} A chat message costs ${CREDIT_COST.chat} credit. A logo costs ${CREDIT_COST.logo} credits. A website build or change costs ${CREDIT_COST.websiteBuild} credits. Credit packs: ${packs}. Up to one month's plan credits roll over. Bought credits never expire.`;
};
// The assistant remembers the conversation for seven days. A cap stops the stored history growing without limit.
const HISTORY_DAYS = 7;
const HISTORY_CAP = 200;
const MAX_STEPS = 6;
const SITE_JSON_LIMIT = 12000;

const SYSTEM = `You are the assistant inside Venture-Pro, helping a small business owner run their websites. Answer clearly and briefly, in British English. Use the tools to look at the owner's sites.
When the owner describes a business idea, help them shape it: ask what they sell, who it is for, where they work and how prices work, then summarise that reading in a few sentences. Tell them the Website Builder will show the same reading back for them to correct before a page is designed. Suggest next steps in this order: website, online booking, card payments, own domain. Explain each step in plain words and ask before doing it. You cannot create a website, booking system or payment account yourself, so point the owner to the right page when they want one.
You cannot change a site directly. When the owner asks for a change, call propose_site_change with the site id and a clear description of the change. The change is saved as a proposal that the owner approves before it goes live, so tell them that in your reply. Never invent facts about the business, its prices, reviews or clients.
For the logo, call change_logo with the change in plain words. The logo is a private draft until the owner uses it on a website, so it changes straight away; say what you changed. You cannot create a logo from chat: if the owner has none yet, point them to the Logo Builder page.`;

const EDIT_SYSTEM = `You change one website for a small business. You are given the current website as JSON. Make the change the owner asked for and nothing else. Keep the design unless asked to change it. Call reply_to_user with one or two plain sentences saying what you changed.`;

const TOOLS = [
  {
    name: 'list_sites',
    description: "List the owner's websites with their ids, titles and addresses.",
    input_schema: { type: 'object', properties: {} },
  },
  {
    name: 'read_site',
    description: "Read one website's content as JSON: its brand, sections and navigation.",
    input_schema: { type: 'object', properties: { siteId: { type: 'string' } }, required: ['siteId'] },
  },
  {
    name: 'propose_site_change',
    description: 'Propose a change to one website. Describe the change in plain words. Nothing changes until the owner approves it.',
    input_schema: {
      type: 'object',
      properties: { siteId: { type: 'string' }, instruction: { type: 'string' } },
      required: ['siteId', 'instruction'],
    },
  },
  {
    name: 'change_logo',
    description: "Change the owner's logo draft (from the Logo Builder page): its icon, shapes, font, colours, layout, background or capitals. Describe the change in plain words. The business name stays as it is.",
    input_schema: { type: 'object', properties: { instruction: { type: 'string' } }, required: ['instruction'] },
  },
];

const ownedSite = (userId, siteId) => prisma.site.findFirst({ where: { id: String(siteId || ''), userId } });

// Compares content without the design key, which is recalculated each time a site is saved.
const contentKey = (content) => JSON.stringify({ ...(content || {}), design: undefined });

const saveProposal = async (userId, site, working, summary) => {
  const proposal = await prisma.assistantProposal.create({
    data: { userId, siteId: site.id, summary, before: site.content, after: working },
  });
  return `Saved proposal ${proposal.id} for "${site.title}": ${summary}. The owner must approve it before it goes live.`;
};

// Page-format sites (a whole page written by the website builder) are changed the same way the builder changes them.
const proposePageChange = async (userId, site, instruction) => {
  const current = JSON.parse(JSON.stringify(site.content));
  const images = Object.keys(current.images || {}).map((key) => ({ key, label: 'uploaded photo' }));
  const { page } = await revisePage({
    model: toolModel('propose_site_change'),
    current,
    instruction,
    briefText: `Business: ${site.title}`,
    kitText: 'Not recorded.',
    history: 'None.',
    images,
  });
  const stock = await fillStockPhotos(page.body, current.stock);
  // The owner's contact details, portfolio, style and photos are kept unless the page itself changes them.
  const working = { ...current, ...page, format: 'page', stock, images: current.images, contact: current.contact, portfolio: current.portfolio, style: current.style };
  if (contentKey(working) === contentKey(site.content)) return 'No change was made. Ask for a more specific change.';
  return saveProposal(userId, site, working, `Updated the page: ${instruction}`);
};

// Runs the section tools on a copy of the site, and saves the result as a proposal for the owner to approve.
const proposeChange = async (userId, site, instruction) => {
  if (site.content?.format === 'page') return proposePageChange(userId, site, instruction);
  let working = JSON.parse(JSON.stringify(site.content));
  const outcome = await runToolLoop({
    model: toolModel('propose_site_change'),
    system: EDIT_SYSTEM,
    context: `Current website as JSON:\n${JSON.stringify(site.content)}`,
    request: `Change request: ${instruction}`,
    tools: WEBSITE_EDIT_TOOLS,
    label: 'assistant site change',
    apply: (name, input) => {
      const result = applyWebsiteTool(working, name, input);
      if (result.content) working = result.content;
      return result;
    },
  });
  if (outcome.actions.length === 0) {
    return `No change was made. ${outcome.reply || 'Ask for a more specific change.'}`;
  }
  if (contentKey(working) === contentKey(site.content)) return 'No change was made. Ask for a more specific change.';

  return saveProposal(userId, site, working, outcome.reply || outcome.actions.join('; '));
};

// `changes` records what was changed during this turn, so the page showing it can refresh.
const payForChange = async (userId, name, work) => {
  const charged = await spendAiCredits(userId, extraCredits(name));
  const decision = toolChargeDecision({ ok: charged.ok, name });
  if (!decision.generate) return decision.reply;
  try {
    const result = await work();
    const after = toolChargeDecision({ ok: true, name, failed: changeFailed(name, result) });
    if (after.refund) await refundAiCredits(userId, after.refund, charged.fromPurchased || 0);
    return result;
  } catch (error) {
    await refundAiCredits(userId, extraCredits(name), charged.fromPurchased || 0);
    throw error;
  }
};

const runTool = async (userId, name, input, changes) => {
  if (name === 'list_sites') {
    const sites = await prisma.site.findMany({ where: { userId }, orderBy: { updatedAt: 'desc' }, select: { id: true, title: true, slug: true, content: true } });
    if (sites.length === 0) return 'This account has no websites yet.';
    return JSON.stringify(sites.map((site) => ({ id: site.id, title: site.title, address: `${site.slug}.venture-pro.io`, format: site.content?.format || 'sections' })));
  }
  if (name === 'change_logo') {
    const instruction = String(input.instruction || '').trim().slice(0, 400);
    if (!instruction) return 'Ask the owner what to change on the logo.';
    const build = await latestLogoBuild(userId);
    if (!build) return 'The owner has no logo yet. Ask them to design one on the Logo Builder page first.';
    const current = cleanLogo(build.state);
    if (!current.name) return 'The logo has no business name yet. Ask the owner to enter it on the Logo Builder page.';
    return payForChange(userId, 'change_logo', async () => {
      const outcome = await designLogo({ userId, name: current.name, instruction, buildId: build.id, model: toolModel('change_logo') });
      changes.logo = true;
      return `Changed the logo: ${outcome.reply}`;
    });
  }
  const site = await ownedSite(userId, input.siteId);
  if (!site) return 'No website with that id belongs to this account.';
  if (name === 'read_site') return JSON.stringify(site.content).slice(0, SITE_JSON_LIMIT);
  if (name === 'propose_site_change') {
    const instruction = String(input.instruction || '').trim().slice(0, 1000);
    if (!instruction) return 'Ask the owner what to change on the website.';
    return payForChange(userId, 'propose_site_change', () => proposeChange(userId, site, instruction));
  }
  return 'Unknown tool.';
};

// Turns the message and its prepared files into content for Claude. Photos and PDFs are sent as they are; other files as text.
const contentFor = (message, attachments) => {
  if (!attachments.length) return message;
  const blocks = [];
  for (const file of attachments) {
    if (file.kind === 'image') {
      blocks.push({ type: 'image', source: { type: 'base64', media_type: file.type, data: file.data } });
    } else if (file.kind === 'pdf') {
      blocks.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: file.data } });
    } else {
      blocks.push({ type: 'text', text: `File "${file.name}":\n${file.text}` });
    }
  }
  blocks.push({ type: 'text', text: message || 'Please look at the attached file(s).' });
  return blocks;
};

// Answers one message. `history` is the earlier conversation as plain text turns. `attachments` are files the owner
// attached, prepared by lib/fileText.js: { name, kind, type, data, text }.
const runTurn = async ({ userId, message, history, attachments = [], changes = {}, context = 'Chat' }) => {
  // Each owner message is tagged with the page it was sent from, so the assistant knows where earlier talk happened.
  const earlier = history.map((turn) => ({
    role: turn.role,
    content: turn.role === 'user' ? `[${turn.context || 'Chat'}] ${turn.text}` : turn.text,
  }));
  const messages = [...earlier, { role: 'user', content: contentFor(message, attachments) }];
  const system = `${SYSTEM}\n${planFacts()}\nThe owner is on the ${context} page now. Messages from other pages are tagged in square brackets. Use them, so the owner does not have to repeat themselves.`;
  let reply = '';

  for (let step = 0; step < MAX_STEPS && !reply; step++) {
    const response = await getAnthropic().messages.create({ model: AI_MODEL_LIGHT, max_tokens: 4000, system, tools: TOOLS, messages });
    logUsage('assistant', response, userId);
    messages.push({ role: 'assistant', content: response.content });

    const calls = response.content.filter((block) => block.type === 'tool_use');
    if (calls.length === 0) {
      reply = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('\n').trim();
      break;
    }
    const results = [];
    for (const call of calls) {
      let text;
      try {
        text = await runTool(userId, call.name, call.input || {}, changes);
      } catch (error) {
        console.error(`Assistant tool ${call.name} failed:`, error.message);
        if (error.message === AI_BUSY) throw error;
        text = error.expose ? error.message : 'That step failed. Tell the owner and ask them to try again.';
      }
      results.push({ type: 'tool_result', tool_use_id: call.id, content: text });
    }
    messages.push({ role: 'user', content: results });
  }

  return reply || 'I could not finish that. Try asking for one change at a time.';
};

module.exports = { runTurn, contentKey, HISTORY_DAYS, HISTORY_CAP, toolModel, extraCredits, toolChargeDecision };
