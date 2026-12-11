// A brand kit is shared only when the owner points at that build and the business name is the same.
const namesMatch = (left, right) => {
  const a = String(left || '').trim().toLowerCase();
  const b = String(right || '').trim().toLowerCase();
  return Boolean(a) && a === b;
};

const businessNameOf = (build) => {
  if (!build) return '';
  if (build.kind === 'logo') return build.state?.name || '';
  return build.brief?.businessName || build.state?.brand?.name || '';
};

const savedKit = (build) => (build?.brief?.kit && typeof build.brief.kit === 'object' ? build.brief.kit : null);

// Returns the kit only when this build belongs to the caller, is the right kind, and the names match.
const kitFromOwnedBuild = (build, { userId, kind, expectedName }) => {
  if (!build || build.userId !== userId || build.kind !== kind) return null;
  if (!namesMatch(businessNameOf(build), expectedName)) return null;
  return savedKit(build);
};

// A logo result is worth saving when the designer drew a mark or took an action. A blank attempt is not.
const logoWasDrawn = (logo, actions) => {
  if (Array.isArray(actions) && actions.length > 0) return true;
  if (!logo || typeof logo !== 'object') return false;
  if (logo.mark) return true;
  return Array.isArray(logo.shapes) && logo.shapes.length > 0 && logo.icon === 'custom';
};

const colourList = (palette) => {
  if (!palette || typeof palette !== 'object') return '';
  return ['bg', 'background', 'text', 'primary', 'accent'].map((key) => palette[key]).filter((value) => typeof value === 'string' && value).join(', ');
};

const lookLine = (build) => {
  const state = build?.state || {};
  const palette = state.palette || state.design?.palette || build?.brief?.kit?.palette;
  const layouts = Array.isArray(state.sections) ? state.sections.map((section) => section?.layout).filter(Boolean) : [];
  const parts = [];
  if (layouts.length) parts.push(`layouts ${layouts.join(', ')}`);
  const colours = colourList(palette);
  if (colours) parts.push(`colours ${colours}`);
  return parts.join('; ');
};

// Text for a new build, from the last two sites, asking for a different layout and palette.
const varietyNote = (builds) => {
  const lines = (Array.isArray(builds) ? builds : []).map(lookLine).filter(Boolean).slice(0, 2);
  if (lines.length === 0) return '';
  return `The owner's last builds used: ${lines.join(' | ')}. Use a clearly different layout and a clearly different palette.`;
};

module.exports = { namesMatch, businessNameOf, kitFromOwnedBuild, logoWasDrawn, varietyNote };
