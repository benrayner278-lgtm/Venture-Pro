const { getAnthropic } = require('../lib/anthropic');
const prisma = require('../lib/prisma');
const { textField, sendError } = require('../lib/inputs');
const { THIN_BRIEF_RULES } = require('../lib/briefGuidance');
const { FONTS } = require('../lib/styleOptions');

// Largest size of each brief field, in characters. The same limits are used when the brief is written to memory.
const BRIEF_LIMITS = { businessName: 120, tagline: 200, features: 1000, callToAction: 200, requests: 500, instruction: 1000, audience: 300, place: 200 };
const SITE_JSON_LIMIT = 500000;
const { sanitizeDesign, sanitizeSections } = require('../lib/designBrief');
const { shortlistLooks, lookDirection, resolveLook } = require('../lib/lookPicker');
const { SECTION_TYPES, WEBSITE_EDIT_TOOLS, applyWebsiteTool } = require('../lib/websiteEdits');
const { runToolLoop } = require('../lib/agentLoop');
const { openBuild, historyForPrompt, recordChange } = require('../lib/builderMemory');
const { createBrandKit, kitForPrompt, cleanKit, kitDirection } = require('../lib/brandKit');
const { logoKitForWebsite } = require('../lib/logoDesign');
const { namesMatch, varietyNote } = require('../lib/kitMatch');
const { cleanLogo } = require('../lib/logoSpec');
const { AI_BUSY } = require('../lib/anthropic');
const { createPage, revisePage } = require('../lib/pageGenerator');
const { cleanStock, fillStockPhotos, addSectionPhotos } = require('../lib/stockPhotos');
const { sanitizeBody, sanitizeCss } = require('../lib/pageSanitizer');
const { logUsage } = require('../lib/usageLog');
const { CREDIT_COST, grantPlanCredits, spendAiCredits, refundAiCredits } = require('../lib/credits');
const { PRESET_IDS } = require('../lib/designPresets');
const { sectionsError, contactProblem } = require('../lib/siteContent');

const EDIT_PROMPT = `You change a website for a small business. You are given the business brief, the earlier requests on this website, and the current website as JSON. Make the change the user asks for, and only that change. Keep everything else that still fits, including the design, unless the request is about the design.

Work with the section tools. Sections are numbered from 0. Use update_section to rewrite a section in place, add_section and remove_section to change what is on the page, move_section to reorder, and update_site for the brand name, tagline, navigation, footer or design. Make all the changes you need before you reply. Write copy that is clear, confident and specific to this business, in British English. Do not invent testimonials, client names, statistics, awards or prices.

When the changes are done, call reply_to_user with one or two plain sentences saying what you changed. If the request is unclear, choose the most sensible reading and say what you chose. If the user refers to something from an earlier request, use the earlier requests to find it.`;

// Keeps only the parts of a site the AI may change, and makes them safe to store and render.
const cleanSiteState = (content) => {
  const { design, ...rest } = content && typeof content === 'object' ? content : {};
  const sections = (Array.isArray(rest.sections) ? rest.sections : []).filter((section) => SECTION_TYPES.includes(section?.type));
  const cleanDesign = sanitizeDesign(design);
  return {
    ...rest,
    brand: rest.brand && typeof rest.brand === 'object' ? rest.brand : { name: '', tagline: '' },
    sections: sanitizeSections(sections),
    ...(cleanDesign ? { design: cleanDesign } : {}),
  };
};

const outlineOf = (sections) =>
  sections.map((section, index) => `${index}: ${section.type}${section.layout ? ` (${section.layout})` : ''}${section.title || section.headline ? ` - ${section.title || section.headline}` : ''}`).join('\n');

// New websites use the section format: typed blocks that the renderer draws, so the AI never writes raw HTML.
// New websites are whole pages. WEBSITE_FORMAT=sections switches new ones back to section blocks.
// A site that was already saved keeps the format it was built in.
const SITE_FORMAT = process.env.WEBSITE_FORMAT === 'sections' ? 'sections' : 'page';

// Page photos are keyed img1 to img8 and must be JPEG data URLs, the same rule the sites controller applies on save.
const IMAGE_KEY = /^img[1-9][0-9]?$/;
const PHOTO_PATTERN = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,400000}$/;
const cleanImages = (images) =>
  Object.fromEntries(
    Object.entries(images && typeof images === 'object' ? images : {})
      .filter(([key, value]) => IMAGE_KEY.test(key) && PHOTO_PATTERN.test(value))
      .slice(0, 8),
  );

// Keeps only what a page needs to be edited and rendered, with the markup and styles made safe.
const cleanPageState = (content) => ({
  format: 'page',
  brand: content.brand && typeof content.brand === 'object' ? content.brand : { name: '', tagline: '' },
  nav: Array.isArray(content.nav) ? content.nav : [],
  palette: content.palette,
  fonts: content.fonts,
  body: sanitizeBody(content.body),
  css: sanitizeCss(content.css),
  images: cleanImages(content.images),
  stock: cleanStock(content.stock),
});

const imageListOf = (images) => Object.keys(images || {}).map((key) => ({ key, label: 'uploaded photo' }));

// The fields the owner typed. Optional ones stay blank rather than being invented here.
const readBrief = (body) => ({
  businessName: textField(body?.businessName, 'Business name', BRIEF_LIMITS.businessName),
  tagline: textField(body?.tagline, 'Tagline', BRIEF_LIMITS.tagline),
  audience: textField(body?.audience, 'Who it is for', BRIEF_LIMITS.audience),
  place: textField(body?.place, 'Where it works', BRIEF_LIMITS.place),
  features: textField(body?.features, 'What the business offers', BRIEF_LIMITS.features),
  callToAction: textField(body?.callToAction, 'Call to action', BRIEF_LIMITS.callToAction),
  requests: textField(body?.requests, 'Specific requests', BRIEF_LIMITS.requests),
});

const briefFieldsFrom = (fields) => ({
  businessName: fields.businessName || '',
  tagline: fields.tagline || '',
  audience: fields.audience || '',
  place: fields.place || '',
  features: fields.features || '',
  callToAction: fields.callToAction || '',
  requests: fields.requests || '',
});

const briefTextFrom = (fields) => `Business name: ${fields.businessName}
Tagline: ${fields.tagline || 'not given, so write one that suits the business'}
Who it is for: ${fields.audience || 'not given'}
Where it works: ${fields.place || 'not given'}
What the business offers: ${fields.features}
Main call to action: ${fields.callToAction || 'not given, so choose the most likely one for this business'}
Specific requests: ${fields.requests || 'none'}`;

// A kit the owner has already corrected. An empty or broken kit is ignored, and a new one is written.
const kitFromBody = (body) => {
  if (!body?.kit || typeof body.kit !== 'object' || Array.isArray(body.kit)) return null;
  const kit = cleanKit(body.kit);
  return kit.positioning ? kit : null;
};

const SYSTEM_PROMPT = `You design and write websites for small businesses. Before writing, think about this business and every request in the brief: what the site must show, who it is for, and what action the visitor should take. Then build a page plan of sections that fits that business, in a sensible order. Do not use a fixed template.

Respond with only a JSON object, no markdown or code fences:
{
  "brand": { "name": string, "tagline": string },
  "nav": [string],
  "sections": [ Section ],
  "footer": { "note": string },
  "design": Design
}

Design is the design brief for this business. Follow the confirmed brand kit: its personality, voice and colours. Use this shape:
{
  "mood": string,                       // three or four words, e.g. "warm, rustic, small-batch"
  "palette": { "bg": hex, "surface": hex, "text": hex, "muted": hex, "accent": hex, "accentText": hex, "border": hex },
  "fonts": { "heading": FontKey, "body": FontKey },
  "headingCase": "none" | "uppercase" | "capitalize",
  "headingWeight": 500 | 600 | 700 | 800 | 900,
  "radius": number,                     // corner roundness in pixels, 0 (square) to 32 (very round)
  "density": "airy" | "balanced" | "dense",
  "effect": "none" | "reveal" | "stack"
}
FontKey is one of: ${Object.keys(FONTS).join(', ')}.
Palette rules: every colour is a six-digit hex code like #1e3a8a. Text must read clearly on the background (at least 4.5 to 1 contrast). accentText must read clearly on accent (at least 3 to 1). Start from the brand kit colours. If the owner chose a look, use that look's colours instead. Keep a light kit on a light page and a dark kit on a dark page. Use the accent for buttons, links and small details. Do not fill large areas with a second bright colour unless the owner asks for it. Always include the design field.

Effect: set "reveal" when the owner asks for sections to fade or rise in as the visitor scrolls, and "stack" when they ask for sections to overlap. Use "none" otherwise. Do not add motion unless the owner asks for it.

Each Section is one of these shapes (the "type" field is required):
Every section may also have a "layout" string, chosen from the list for its type. Pick the layout that suits the content, and vary layouts so the page does not repeat the same arrangement. Layouts by type: hero (centred, split, editorial), text (centred, columns), cards (grid, list, numbered), steps (timeline, columns), gallery (grid, featured, list), pricing (cards, rows), faq (accordion, columns), contact (centred, split), cta (banner, inline).
- { "type": "hero", "eyebrow": string, "headline": string, "subheadline": string, "primaryCta": string, "secondaryCta": string, "photoQuery": string }  (photoQuery is two to four plain words for a photo of the business or its setting, such as "bakery counter morning", with no quotation marks)
- { "type": "text", "title": string, "paragraphs": [string] }
- { "type": "cards", "title": string, "intro": string, "items": [{ "title": string, "description": string }] }  (use for features, benefits, services, values)
- { "type": "steps", "title": string, "items": [{ "title": string, "description": string }] }  (use for how it works or a process)
- { "type": "gallery", "title": string, "intro": string, "items": [{ "title": string, "description": string, "tag": string, "photoQuery": string }] }  (use for showing work, projects, case studies, portfolio pieces; describe each item in plain words, never claim real clients; photoQuery is two to four plain words for a photo that would suit the item, such as "yoga studio interior", and has no quotation marks)
- { "type": "pricing", "title": string, "tiers": [{ "name": string, "price": string, "description": string, "features": [string] }] }
- { "type": "faq", "title": string, "items": [{ "question": string, "answer": string }] }
- { "type": "contact", "title": string, "body": string, "email": string, "phone": string }
- { "type": "cta", "headline": string, "body": string, "button": string }
- { "type": "custom", "title": string, "paragraphs": [string] }  (use only when nothing else fits)

Rules:
- Every feature, service or request in the brief must appear somewhere on the page. If the brief asks for something like "show our work", include a gallery section for it.
- Include a hero first and a clear next step at the end. Use only the sections the business needs, usually three to six. Do not add a gallery, a price table or a list of questions unless the brief gives you something real to put there.
- Keep headlines under 10 words and copy clear, confident and specific to this business. Use British English.
- Do not invent testimonials, client names, statistics, awards, or prices. Use "pricing" only if the brief supplies prices; otherwise skip it.
- Do not invent email addresses or phone numbers; leave them as empty strings unless the brief gives them.
- For gallery items, describe the kind of work the business does, using placeholder-style descriptions the owner can edit.
${THIN_BRIEF_RULES}`;

const parseContent = (text) => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const content = JSON.parse(cleaned);
  if (!content.brand || !Array.isArray(content.sections) || content.sections.length === 0) {
    throw new Error('Response was missing brand or sections');
  }
  content.sections = content.sections.filter((section) => SECTION_TYPES.includes(section.type));
  if (content.sections.length === 0) {
    throw new Error('No valid sections returned');
  }
  content.sections = sanitizeSections(content.sections);
  content.design = sanitizeDesign(content.design);
  if (!content.design) delete content.design;
  return content;
};

// Puts the owner's saved logo for this business into the page header. A logo for a different name is left out.
const withBusinessLogo = async (userId, content, businessName) => {
  if (!content || content.brand?.logo) return content;
  const name = businessName || content.brand?.name;
  const builds = await prisma.builderProject.findMany({
    where: { userId, kind: 'logo' },
    orderBy: { updatedAt: 'desc' },
    take: 8,
    select: { state: true },
  });
  const match = builds.find((build) => namesMatch(build.state?.name, name));
  if (!match) return content;
  return { ...content, brand: { ...(content.brand || {}), name: content.brand?.name || name, logo: cleanLogo(match.state) } };
};

// Reads the business and returns the brand kit for the owner to correct before a page is designed.
const prepareKit = async (req, res) => {
  let spent = 0;
  let bought = 0;
  try {
    const fields = readBrief(req.body);
    if (!fields.businessName || !fields.features) {
      return res.status(400).json({ error: 'Business name and what the business offers are required' });
    }
    if (!process.env.ANTHROPIC_API_KEY) {
      return res.status(503).json({ error: 'The AI service is not available right now.' });
    }
    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!owner) return res.status(404).json({ error: 'User not found' });
    const reused = await logoKitForWebsite({ userId: req.userId, logoBuildId: req.body?.logoBuildId, businessName: fields.businessName });
    if (reused) return res.json({ kit: cleanKit(reused) });
    await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.chat);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    spent = CREDIT_COST.chat;
    bought = charged.fromPurchased || 0;
    const kit = await createBrandKit(briefTextFrom(fields));
    if (!kit) {
      await refundAiCredits(req.userId, spent, bought);
      spent = 0;
      console.error('Website kit failed');
      return res.status(503).json({ error: AI_BUSY });
    }
    res.json({ kit });
  } catch (error) {
    if (spent) await refundAiCredits(req.userId, spent, bought);
    console.error('Prepare kit error:', error);
    sendError(res, error, 'Could not read the business. Please try again.');
  }
};

const pickLooks = async (req, res) => {
  let spent = 0;
  let bought = 0;
  try {
    const fields = readBrief(req.body);
    if (!fields.businessName || !fields.features) return res.status(400).json({ error: 'Business name and what it offers are needed to choose a look' });
    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.chat);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    spent = CREDIT_COST.chat;
    bought = charged.fromPurchased || 0;
    const looks = await shortlistLooks({ brief: briefTextFrom(fields) });
    res.json({ looks });
  } catch (error) {
    if (spent) await refundAiCredits(req.userId, spent, bought);
    console.error('Pick looks error:', error);
    sendError(res, error, 'Could not choose looks. You can still design from the brand kit.');
  }
};

const generateWebsite = async (req, res) => {
  // Set when this change is paid for with credits, so a failed AI call can give them back.
  let creditsSpent = 0;
  let bought = 0;
  try {
    const { currentContent, buildId, look } = req.body || {};
    const { businessName, tagline, features, callToAction, requests, audience, place } = readBrief(req.body);
    const instruction = textField(req.body?.instruction, 'Change request', BRIEF_LIMITS.instruction);
    if (currentContent !== undefined && (typeof currentContent !== 'object' || JSON.stringify(currentContent).length > SITE_JSON_LIMIT)) {
      return res.status(400).json({ error: 'The website is too large to change in one go' });
    }
    // A chosen look replaces the kit's colours. With no look, the confirmed brand kit is the design.
    const chosenLook = resolveLook(look);
    const directionFor = (brand) =>
      chosenLook
        ? `${lookDirection(chosenLook)}These colours replace the brand kit palette because the owner chose this look. The brand kit still decides the words and which sections exist.`
        : kitDirection(brand);

    // If a project is given, it must belong to the caller
    const { projectId } = req.body || {};
    if (projectId) {
      const project = await prisma.project.findUnique({ where: { id: projectId } });
      if (!project) return res.status(404).json({ error: 'Project not found' });
      if (project.userId !== req.userId) return res.status(404).json({ error: 'Project not found' });
    }

    // A change to an existing website goes through the section tools, with the build's earlier requests as memory.
    // A change does not resend the brief, so it reads the brief saved with the build.
    const isChange = Boolean(instruction) && Boolean(currentContent || buildId);
    const freshDirection = req.body?.freshDirection === true && isChange;
    const changeRequest = freshDirection
      ? 'Take a clearly different design direction from the current page. Change the layout, the type scale and the colour idea. Keep the business name and every fact. Do not invent testimonials, prices, statistics or contact details.'
      : instruction;
    if (!isChange && (!businessName || !features)) {
      return res.status(400).json({ error: 'Business name and what the business offers are required' });
    }

    let briefFields = briefFieldsFrom({ businessName, tagline, features, callToAction, requests, audience, place });
    let brief = briefTextFrom(briefFields);

    if (isChange) {
      // Every website change uses credits. The plan's monthly credits are added on the 1st.
      const owner = await prisma.user.findUnique({ where: { id: req.userId } });
      if (!owner) return res.status(404).json({ error: 'User not found' });
      await grantPlanCredits(owner);
      const charged = await spendAiCredits(req.userId, freshDirection ? CREDIT_COST.websiteBuild : CREDIT_COST.websiteChange);
      if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
      creditsSpent = freshDirection ? CREDIT_COST.websiteBuild : CREDIT_COST.websiteChange;
      bought = charged.fromPurchased || 0;

      const build = await openBuild({
        userId: req.userId,
        kind: 'website',
        buildId: typeof buildId === 'string' ? buildId : undefined,
        brief: briefFields,
        state: currentContent ? (currentContent.format === 'page' ? cleanPageState(currentContent) : cleanSiteState(currentContent)) : undefined,
      });
      // The saved brief is the one the site was built from, so the change keeps the same business details.
      if (build.brief && build.brief.businessName) {
        briefFields = briefFieldsFrom(build.brief);
        brief = briefTextFrom(briefFields);
      }
      if (build.state?.format === 'page') {
        const current = build.state;
        const { page } = await revisePage({
          current,
          instruction: changeRequest,
          briefText: brief,
          kitText: kitForPrompt(build.brief?.kit),
          history: historyForPrompt(build),
          images: imageListOf(current.images),
        });
        const stock = await fillStockPhotos(page.body, current.stock);
        const content = { ...cleanPageState({ ...page, stock }), images: current.images };
        const reply = `Updated the page for ${content.brand?.name || briefFields.businessName}.`;
        await recordChange(build, { request: changeRequest, reply, actions: ['updated the page'], state: content });
        return res.json({ content, buildId: build.id, reply });
      }
      let content = cleanSiteState(build.state);
      if (content.sections.length === 0) return res.status(400).json({ error: 'Build a website first, then ask for changes' });

      const context = `Business brief:
${brief}

Brand kit:
${kitForPrompt(build.brief?.kit)}

Earlier requests on this website, oldest first:
${historyForPrompt(build)}

Current website, sections numbered from 0:
${outlineOf(content.sections)}

Full website as JSON:
${JSON.stringify(content)}`;

      const outcome = await runToolLoop({
        system: EDIT_PROMPT,
        context,
        request: `Change request: ${changeRequest}`,
        tools: WEBSITE_EDIT_TOOLS,
        label: 'website edit',
        apply: (name, input) => {
          const result = applyWebsiteTool(content, name, input);
          if (result.content) content = result.content;
          return result;
        },
      });

      const reply = outcome.reply || (outcome.actions.length ? 'I made the changes you asked for.' : 'I could not make that change. Try describing it more specifically.');
      await recordChange(build, { request: changeRequest, reply, actions: outcome.actions, state: content });
      return res.json({ content, buildId: build.id, reply });
    }

    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!owner) return res.status(404).json({ error: 'User not found' });
    await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.websiteBuild);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    creditsSpent = CREDIT_COST.websiteBuild;
    bought = charged.fromPurchased || 0;

    const earlier = await prisma.builderProject.findMany({
      where: { userId: req.userId, kind: 'website' },
      orderBy: { updatedAt: 'desc' },
      take: 2,
      select: { state: true, brief: true },
    });
    const variety = varietyNote(earlier);
    const kit = kitFromBody(req.body) || (await logoKitForWebsite({ userId: req.userId, logoBuildId: req.body?.logoBuildId, businessName })) || (await createBrandKit(brief));
    const direction = directionFor(kit);

    if (SITE_FORMAT === 'page') {
      const { page } = await createPage({ briefText: [brief, direction, variety].filter(Boolean).join('\n\n'), kitText: kitForPrompt(kit) });
      const stock = await fillStockPhotos(page.body, {});
      const content = await withBusinessLogo(req.userId, cleanPageState({ ...page, images: {}, stock }), businessName);
      const reply = `Designed a new page for ${content.brand?.name || businessName}. Ask for changes below.`;
      const build = await openBuild({ userId: req.userId, kind: 'website', brief: { ...briefFields, kit }, state: content });
      await recordChange(build, { request: 'Built the website from the brief.', reply, actions: ['designed the page'], state: content });
      return res.json({ content, buildId: build.id, reply });
    }

    const userMessage = `Plan and write the website for this business. Build it from the confirmed brand kit and the brief.\n\n${direction}\n\n${variety}\n\nBrand kit:\n${kitForPrompt(kit)}\n\nBusiness brief:\n${brief}`;

    let content;
    let lastError;
    for (let attempt = 0; attempt < 2 && !content; attempt++) {
      const response = await getAnthropic().messages.create({
        model: require('../lib/model').AI_MODEL,
        max_tokens: 16000,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: userMessage }],
      });
      logUsage(`website create attempt ${attempt + 1}`, response, req.userId);
      const text = response.content.find((block) => block.type === 'text')?.text || '';
      try {
        if (response.stop_reason === 'max_tokens') {
          throw new Error('Response was cut off before the JSON finished');
        }
        content = await addSectionPhotos(parseContent(text));
      } catch (error) {
        lastError = error;
      }
    }

    if (!content) {
      throw lastError;
    }

    const reply = `Built a new website for ${businessName}.`;
    content = await withBusinessLogo(req.userId, content, businessName);
    const build = await openBuild({ userId: req.userId, kind: 'website', brief: { ...briefFields, kit }, state: content });
    await recordChange(build, { request: 'Built the website from the brief.', reply, actions: ['built the website'], state: content });
    res.json({ content, buildId: build.id, reply });
  } catch (error) {
    if (creditsSpent) await refundAiCredits(req.userId, creditsSpent, bought);
    // Only our own errors pass through. An AI error (such as a rejected API key, which is also a 401) must not look like a login problem.
    if (error.expose) return res.status(error.status).json({ error: error.message });
    console.error('Generate website error:', error);
    sendError(res, error, 'Failed to generate website');
  }
};

const PROOFREAD_PROMPT = `You check text for spelling and punctuation mistakes. Fix only spelling, capitalisation, punctuation and obvious typos. Keep the meaning, wording, tone and British English spelling. Do not rephrase anything.

Respond with only a JSON object, no markdown or code fences:
{"corrected": string, "changes": [{"from": string, "to": string}]}
If the text is already correct, return it unchanged with an empty changes array.`;

const MAX_PROOFREAD_CHARS = 2000;

const proofreadText = async (req, res) => {
  let spent = 0;
  let bought = 0;
  try {
    const text = typeof req.body?.text === 'string' ? req.body.text : '';
    if (!text.trim()) return res.status(400).json({ error: 'There is no text to check' });
    if (text.length > MAX_PROOFREAD_CHARS) {
      return res.status(400).json({ error: `Check up to ${MAX_PROOFREAD_CHARS} characters at a time` });
    }

    const owner = await prisma.user.findUnique({ where: { id: req.userId } });
    if (owner) await grantPlanCredits(owner);
    const charged = await spendAiCredits(req.userId, CREDIT_COST.chat);
    if (!charged.ok) return res.status(charged.status).json({ error: charged.error });
    spent = CREDIT_COST.chat;
    bought = charged.fromPurchased || 0;
    const response = await getAnthropic().messages.create({
      model: require('../lib/model').AI_MODEL_LIGHT,
      max_tokens: 2000,
      system: PROOFREAD_PROMPT,
      messages: [{ role: 'user', content: text }],
    });
    logUsage('proofread', response, req.userId);
    if (response.stop_reason === 'max_tokens') throw new Error('Proofread response was cut off');
    const reply = response.content.find((block) => block.type === 'text')?.text || '';
    const cleaned = reply.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
    const result = JSON.parse(cleaned);
    if (typeof result.corrected !== 'string') throw new Error('Proofread response had no corrected text');

    const changes = (Array.isArray(result.changes) ? result.changes : [])
      .filter((change) => change && typeof change.from === 'string' && typeof change.to === 'string')
      .slice(0, 20);
    spent = 0;
    res.json({ corrected: result.corrected, changes });
  } catch (error) {
    if (spent) await refundAiCredits(req.userId, spent, bought);
    console.error('Proofread error:', error);
    sendError(res, error, 'Could not check the text');
  }
};

// Keeps the builder's own choices (preset, layout shuffle, and the AI design the owner can go back to) with the build.
const cleanBuilder = (builder) => {
  const b = builder && typeof builder === 'object' ? builder : {};
  const shuffle = Number.isInteger(b.shuffle) && b.shuffle >= 0 && b.shuffle <= 1000000 ? b.shuffle : null;
  return {
    themeId: b.themeId === 'brief' || PRESET_IDS.includes(b.themeId) ? b.themeId : null,
    shuffle,
    briefDesign: sanitizeDesign(b.briefDesign) || null,
  };
};

// A page body and its CSS can be long. Every other text field stays short, except a JPEG photo stored as a data URL.
const oversizedText = (value, key = '') => {
  if (typeof value === 'string') {
    if (/^data:image\/(?:jpeg|webp);base64,/.test(value)) return value.length > 400000 ? 'A photo' : '';
    const limit = key === 'body' ? 200000 : key === 'css' ? 40000 : 2000;
    return value.length > limit ? (key || 'A text field') : '';
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = oversizedText(item);
      if (found) return found;
    }
    return '';
  }
  if (value && typeof value === 'object') {
    for (const [child, item] of Object.entries(value)) {
      const found = oversizedText(item, child);
      if (found) return found;
    }
  }
  return '';
};

// Saves the site the browser is showing, so edits and choices survive leaving the builder (for example to Billing).
const saveWebsite = async (req, res) => {
  try {
    const { buildId, content, builder } = req.body || {};
    if (typeof buildId !== 'string' || !content || typeof content !== 'object' || Array.isArray(content)) {
      return res.status(400).json({ error: 'A build and its content are required' });
    }
    const brand = content.brand;
    if (!brand || typeof brand !== 'object' || Array.isArray(brand) || typeof brand.name !== 'string' || brand.name.trim().length > 120) {
      return res.status(400).json({ error: 'The business name must be text of 120 characters or fewer' });
    }
    if (brand.tagline !== undefined && brand.tagline !== null && (typeof brand.tagline !== 'string' || brand.tagline.trim().length > 200)) {
      return res.status(400).json({ error: 'The tagline must be text of 200 characters or fewer' });
    }
    const allowedKeys = new Set(['nav', 'brand', 'sections', 'design', 'contact', 'portfolio', 'style', 'format', 'body', 'css', 'images', 'stock', 'palette', 'fonts', 'footer']);
    const unknown = Object.keys(content).find((key) => !allowedKeys.has(key));
    if (unknown) return res.status(400).json({ error: `The field ${unknown} cannot be saved` });
    if (/javascript\s*:/i.test(JSON.stringify(content))) return res.status(400).json({ error: 'Links must start with http:// or https://' });
    const sectionProblem = sectionsError(content);
    if (sectionProblem) return res.status(400).json({ error: sectionProblem });
    const contactIssue = contactProblem(content.contact);
    if (contactIssue) return res.status(400).json({ error: contactIssue });
    const longField = oversizedText(content);
    if (longField) return res.status(400).json({ error: `${longField} is too long` });

    const build = await prisma.builderProject.findUnique({ where: { id: buildId } });
    if (!build || build.kind !== 'website') return res.status(404).json({ error: 'Build not found' });
    if (build.userId !== req.userId) return res.status(403).json({ error: 'Forbidden' });

    // Contact details, portfolio and style are checked the same way as a published site.
    const { cleanContent } = require('./sitesController');
    const state = cleanContent(content);
    if (!state) return res.status(400).json({ error: 'A build and its content are required' });
    const brief = { ...(build.brief && typeof build.brief === 'object' ? build.brief : {}), builder: cleanBuilder(builder) };
    await prisma.builderProject.update({ where: { id: buildId }, data: { state, brief } });
    res.json({ saved: true });
  } catch (error) {
    console.error('Save website error:', error);
    res.status(500).json({ error: 'Could not save the website' });
  }
};

// True when a saved build holds a site that can be shown.
const hasSite = (state) => {
  if (!state || typeof state !== 'object') return false;
  if (state.format === 'page') return Boolean(state.body);
  return Array.isArray(state.sections) && state.sections.length > 0;
};

// Returns the most recently saved website, so the builder opens it again in either format.
const latestWebsite = async (req, res) => {
  try {
    const builds = await prisma.builderProject.findMany({
      where: { userId: req.userId, kind: 'website' },
      orderBy: { updatedAt: 'desc' },
      take: 20,
    });
    const build = builds.find((item) => hasSite(item.state));
    if (!build) return res.json({ buildId: null, content: null, builder: null });
    res.json({ buildId: build.id, content: build.state, builder: build.brief?.builder || null });
  } catch (error) {
    console.error('Load website error:', error);
    res.status(500).json({ error: 'Could not load the website' });
  }
};

module.exports = { generateWebsite, prepareKit, pickLooks, proofreadText, saveWebsite, latestWebsite };
