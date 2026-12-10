// Designs and changes a business logo. Used by the Logo Builder page (new logo, and changes made with the form)
// and by the shared assistant (changes asked for in chat). The logo is a private draft until the owner uses it on a site.
const { cleanLogo } = require('./logoSpec');
const { marksForPrompt } = require('./logoMarks');
const { runToolLoop } = require('./agentLoop');
const { LOGO_EDIT_TOOLS, applyLogoTool } = require('./logoEdits');
const { openBuild, historyForPrompt, recordChange } = require('./builderMemory');
const { createBrandKit, kitForPrompt } = require('./brandKit');
const prisma = require('./prisma');

// The designer works from the brand kit, draws the mark, and checks its own preview before it replies.
const DESIGN_PROMPT = `You design logos for small businesses, the way a good independent designer would. You are given a brand kit for the business: its positioning, audience, personality, palette and logo idea. The logo should carry one clear idea from that kit.

The business name is fixed. It is given to you and must appear on the logo exactly as written. Never change it, shorten it, translate it or invent a name, and never add a tagline or slogan. The user sets the name and tagline themselves.

Marks you can set with update_logo (use the id):
${marksForPrompt()}

How to work:
1. Draw your own mark first, from the logo idea. A custom mark can use up to 16 shapes and paths. Aim for a simple, memorable silhouette that still reads at small sizes. Monograms (stylised initials as shapes), letterform marks and negative-space ideas are welcome. Set fill to "none" and a strokeWidth when an outline will read more clearly than a solid shape. Use a stock mark from the list only when that mark truly fits better than anything you would draw. Set mark to its id in that case, and do not also send shapes.
2. Keep the font from the brand kit (the logo starts with it). Change it only if the mark cannot work in that font, and say why in your reply. Choose the colours, an optional gradient on the mark, the layout and the background to suit the personality. Text must read clearly on the background. Use layout "side" or "stacked" when there is a mark. Use "wordmark" only when the name itself should be the logo and there should be no symbol.
3. Call preview_logo to see the result. If the mark is the wrong idea, redraw it or switch to a stock mark that fits better. If the text is cramped or the colours clash, fix that.
4. Call reply_to_user with one or two plain sentences: the idea behind the logo and what you chose.

For a change request on an existing logo, keep everything the user did not ask about, and say what you changed.
If the user asks a question or wants ideas without asking for a change, answer in reply_to_user and do not call update_logo.`;

// The owner's most recent logo draft, or null if they have not designed one yet.
const latestLogoBuild = (userId) => prisma.builderProject.findFirst({ where: { userId, kind: 'logo' }, orderBy: { updatedAt: 'desc' } });

const savedKit = (build) => (build?.brief?.kit && typeof build.brief.kit === 'object' ? build.brief.kit : null);

const latestWebsiteKit = async (userId) => {
  const build = await prisma.builderProject.findFirst({ where: { userId, kind: 'website' }, orderBy: { updatedAt: 'desc' }, select: { brief: true } });
  return savedKit(build);
};

// Creates a logo (when there is no buildId and no current logo) or changes the existing one.
// Returns the logo, the build id and the reply for the owner. The name always comes from the owner, never from the AI.
const designLogo = async ({ userId, name, description = '', current = null, instruction = '', buildId, kit = null, model = null }) => {
  // A change to an existing logo goes through the design loop. A new logo starts from the brand kit.
  const isChange = Boolean(instruction) && Boolean(current || buildId);

  let build;
  let context;
  let request;
  if (!isChange) {
    const kitToUse = kit || (await latestWebsiteKit(userId)) || (await createBrandKit(`Business description: ${description}`));
    build = await openBuild({ userId, kind: 'logo', brief: { description, kit: kitToUse }, state: cleanLogo({ font: kitToUse?.logoFont, name }) });
    context = `Business name (fixed, on the logo exactly as written): ${name}\nBusiness: ${description}\n\nBrand kit:\n${kitForPrompt(kitToUse)}`;
    request = 'Design the logo for this business.';
  } else {
    build = await openBuild({ userId, kind: 'logo', buildId, state: current ? cleanLogo({ ...current, name }) : undefined });
    context = `Business name (fixed, on the logo exactly as written): ${name}
Business: ${build.brief?.description || 'not recorded'}

Brand kit:
${kitForPrompt(build.brief?.kit)}

Earlier requests on this logo, oldest first:
${historyForPrompt(build)}`;
    request = `Change request: ${instruction}`;
  }

  let logo = { ...cleanLogo(build.state), name };
  const outcome = await runToolLoop({
    model,
    system: DESIGN_PROMPT,
    context: `${context}\n\nCurrent logo as JSON:\n${JSON.stringify(logo)}`,
    request,
    tools: [...LOGO_EDIT_TOOLS],
    label: isChange ? 'logo change' : 'logo create',
    apply: (toolName, input) => {
      const result = applyLogoTool(logo, toolName, input);
      if (result.logo) logo = result.logo;
      return result;
    },
  });

  logo = { ...logo, name };
  const reply = outcome.reply || (outcome.actions.length ? 'I made the changes you asked for.' : 'I could not make that change. Try describing it more specifically.');
  await recordChange(build, {
    request: isChange ? instruction : description,
    reply,
    actions: isChange ? outcome.actions : ['designed the logo', ...outcome.actions],
    state: logo,
  });
  return { logo, buildId: build.id, reply };
};

// Three clearly different concepts. The brand kit is written once. Nothing is saved until the owner picks one.
const designConcepts = async ({ name, description, count = 3, kit = null, userId }) => {
  const kitToUse = kit || (userId ? await latestWebsiteKit(userId) : null) || (await createBrandKit(`Business description: ${description}`));
  const start = cleanLogo({ font: kitToUse?.logoFont, name });
    const concepts = [];
    for (let index = 0; index < count; index += 1) {
      const earlier = concepts.map((item, number) => `Concept ${number + 1}: ${item.reply}`).join('\n') || 'None yet.';
      try {
        let logo = { ...start, name };
        const outcome = await runToolLoop({
          system: `${DESIGN_PROMPT}\n\nThis is concept ${index + 1} of 3. Make the mark idea, the layout and the colours clearly different from the concepts already described.`,
          context: `Business name (fixed, on the logo exactly as written): ${name}\nBusiness: ${description}\n\nBrand kit:\n${kitForPrompt(kitToUse)}\n\nConcepts already designed:\n${earlier}\n\nCurrent logo as JSON:\n${JSON.stringify(logo)}`,
          request: 'Design this concept.',
          tools: [...LOGO_EDIT_TOOLS],
          label: `logo concept ${index + 1}`,
          apply: (toolName, input) => {
            const result = applyLogoTool(logo, toolName, input);
            if (result.logo) logo = result.logo;
            return result;
          },
        });
        logo = { ...logo, name };
        concepts.push({ logo, reply: outcome.reply || 'A different idea for the same name.' });
      } catch (error) {
        console.error(`Logo concept ${index + 1} failed:`, error.message);
      }
    }
    return { concepts };
};

module.exports = { designLogo, designConcepts, latestLogoBuild, latestWebsiteKit, savedKit };
