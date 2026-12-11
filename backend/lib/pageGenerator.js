// Writes a complete page for a business: its own layout, styles and graphics, rather than fixed section blocks.
const { getAnthropic, callModel } = require('./anthropic');
const { FONTS } = require('./styleOptions');
const { renderPage } = require('./pageRenderer');
const { logUsage } = require('./usageLog');
const { THIN_BRIEF_RULES } = require('./briefGuidance');

const PAGE_PROMPT = `You design and build one-page websites for small businesses. You are given the business brief and its brand kit. Design a page that could only belong to this business, and that looks nothing like a generic template.

Start by deciding the kind of page this business needs. These kinds are a starting point. You may combine them, or invent a layout, when that fits the business better:
- image-led landing page: a large picture as the hero, with a short, direct call to action
- type-led page: a big headline, lots of white space and very few elements
- service landing page: a clear promise, a row of trust points, numbered services and a closing call to action
- product or shop page: a promo strip, a grid of product or offer cards and a simple navigation
- editorial page: long-form layout with a strong typographic hierarchy, columns and pull quotes
- data-led page: stats strip, comparison blocks and dense, tidy typography

Be distinctive. Make bold, confident design choices that suit this brand's personality and motifs from the kit: expressive type scale, asymmetric or overlapping layouts, colour blocks, gradients, patterns, inline SVG shapes and illustrations, and tasteful CSS animation (hover states, subtle entrance motion that respects prefers-reduced-motion). Avoid anything that looks like a generic template. Before writing, decide one strong design idea for this business and carry it through the whole page.

Follow the brand kit when one is given: its personality, voice, colours and the things it says to avoid. Keep a light kit on a light page and a dark kit on a dark page. Use one clear typeface pairing. The accent is for buttons, links and the strong colour idea.

Respond with only a JSON object, no markdown or code fences:
{
  "brand": { "name": string, "tagline": string },
  "nav": [ { "label": string, "href": string } ],
  "palette": { "bg": "#rrggbb", "surface": "#rrggbb", "text": "#rrggbb", "muted": "#rrggbb", "accent": "#rrggbb", "accentText": "#rrggbb", "border": "#rrggbb" },
  "fonts": { "heading": FontKey, "body": FontKey },
  "body": string,
  "css": string
}
FontKey is one of: ${Object.keys(FONTS).join(', ')}.

Rules for "body": the markup inside <body> only. Use semantic tags (header, nav, main, section, footer). Give each section an id, and link to it with href="#id". Links to other sites are not allowed.
Rules for "css": styles for the markup. Use the colour and font variables: var(--bg), var(--surface), var(--text), var(--muted), var(--accent), var(--accent-text), var(--border), var(--font-heading), var(--font-body). Include a mobile layout with @media (max-width: 760px). Do not use @import, external URLs, or any url() other than inline data images.
Rules for pictures:
- Use the owner's uploaded images wherever a picture fits: <img data-image="KEY" alt="what the picture shows">, using a KEY from the list of uploads.
- Where no upload fits, use <img data-stock="two to four search words" alt="what the picture should show">. It is replaced with a licensed stock photo.
- Never draw realistic people, products or places as fake photos. Use the owner's uploads or stock photos for those.
- Inline SVG illustrations and decorative graphics are welcome when they are clearly drawn, not photographs.
Rules for the whole page:
- No JavaScript, no forms, no style attributes, no external images or fonts.
- Palette: text must read clearly on the background (at least 4.5 to 1), and accentText must read clearly on accent (at least 3 to 1). Use the brand kit colours.
- Contact: use mailto: or tel: links only if the brief gives an address or number. Otherwise use an in-page call to action. Never invent contact details, testimonials, client names, statistics, awards or prices.
- Copy is British English, clear, confident and specific to this business.
${THIN_BRIEF_RULES}`;

const HEX = /^#[0-9a-fA-F]{6}$/;

// The owner's uploads, as a list the model can refer to by key.
const imageList = (images) =>
  images.length
    ? `Images the owner uploaded (use these by key):\n${images.map((image) => `- ${image.key}: ${image.label || 'no description'}`).join('\n')}`
    : 'The owner has not uploaded any images.';

// Reads the model's JSON and checks the parts that the renderer needs.
const parsePage = (text) => {
  const cleaned = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const page = JSON.parse(cleaned);
  if (!page || typeof page.body !== 'string' || page.body.trim().length < 50) throw new Error('Page body was missing');
  if (typeof page.css !== 'string') page.css = '';
  if (!page.palette || !Object.values(page.palette).every((value) => HEX.test(value))) throw new Error('Palette was invalid');
  return page;
};

// Calls the model for a page and checks the answer. Used for new pages and for changes.
const askForPage = async (label, system, userText, model) => {
  const response = await callModel(() => {
    const stream = getAnthropic().messages.stream({
      model: model || require('./model').AI_MODEL,
      max_tokens: 16000,
      system,
      messages: [{ role: 'user', content: userText }],
    });
    return stream.finalMessage();
  });
  logUsage(label, response);
  if (response.stop_reason === 'max_tokens') throw new Error('The page was cut off');
  const text = response.content.find((block) => block.type === 'text')?.text || '';
  return parsePage(text);
};

// Writes a new page. `images` is a list of { key, label } for the owner's uploads.
// A page that is cut off or does not parse is tried once more, as the section builder does.
const createPage = async ({ briefText, kitText, images = [] }) => {
  const userText = `${briefText}\n\nBrand kit:\n${kitText}\n\n${imageList(images)}`;
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return { page: await askForPage('page create', PAGE_PROMPT, userText) };
    } catch (error) {
      console.error(`Page create attempt ${attempt + 1} failed:`, error.message);
      lastError = error;
    }
  }
  throw lastError;
};

// Changes an existing page as a whole, keeping what the owner did not ask about.
const revisePage = async ({ current, instruction, briefText, kitText, history, images = [], model }) => {
  // The photos' bytes are not sent to the AI. It only needs the keys, and the server keeps the photos as they are.
  const outline = {
    ...current,
    images: Object.fromEntries(Object.keys(current.images || {}).map((key) => [key, 'uploaded photo'])),
    stock: Object.fromEntries(Object.keys(current.stock || {}).map((key) => [key, 'stock photo'])),
  };
  const userText = `${briefText}

Brand kit:
${kitText}

Earlier requests on this page, oldest first:
${history}

${imageList(images)}

Current page as JSON:
${JSON.stringify(outline)}

Change request: ${instruction}

Return the whole updated page as JSON. Keep everything the request does not ask to change.`;
  // Like creating a page, a change that is cut off or does not parse is tried once more before it fails.
  const system = `${PAGE_PROMPT}\n\nYou are changing an existing page. Keep its design unless the request asks for a design change.`;
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return { page: await askForPage('page change', system, userText, model) };
    } catch (error) {
      console.error(`Page change attempt ${attempt + 1} failed:`, error.message);
      lastError = error;
    }
  }
  throw lastError;
};

// Renders the page as a standalone document. Images are resolved by the renderer, not here.
const toDocument = (page, images) =>
  renderPage({ brand: page.brand, palette: page.palette, fonts: page.fonts, body: page.body, css: page.css, images });

module.exports = { createPage, revisePage, parsePage, toDocument, PAGE_PROMPT };
