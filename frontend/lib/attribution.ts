// Remembers where a visitor came from (?ref= and the utm_ tags on the link they arrived on), so sign-up can save it.
// The first link wins for 30 days, so a later visit from somewhere else does not replace where they first heard of us.
// Only kept in this browser until sign-up. No personal details are stored.

export type Attribution = { ref?: string; utmSource?: string; utmMedium?: string; utmCampaign?: string; utmContent?: string };

const KEY = 'vp_attribution';
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const PARAMS: Record<string, keyof Attribution> = {
  ref: 'ref',
  utm_source: 'utmSource',
  utm_medium: 'utmMedium',
  utm_campaign: 'utmCampaign',
  utm_content: 'utmContent',
};

export function readAttribution(): Attribution {
  if (typeof window === 'undefined') return {};
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (!saved || typeof saved !== 'object' || Date.now() - Number(saved.at) > KEEP_MS) return {};
    const out: Attribution = {};
    for (const field of Object.values(PARAMS)) {
      if (typeof saved[field] === 'string' && saved[field]) out[field] = saved[field];
    }
    return out;
  } catch {
    return {};
  }
}

// Called on every page load. Saves the tags from the address bar, if there are any and none are saved yet.
export function captureAttribution() {
  if (typeof window === 'undefined') return;
  try {
    const params = new URLSearchParams(window.location.search);
    const found: Attribution = {};
    for (const [param, field] of Object.entries(PARAMS)) {
      const value = (params.get(param) || '').trim().slice(0, 100);
      if (value) found[field] = value;
    }
    if (Object.keys(found).length === 0) return;
    if (Object.keys(readAttribution()).length > 0) return;
    localStorage.setItem(KEY, JSON.stringify({ ...found, at: Date.now() }));
  } catch {
    // Private browsing can refuse storage. Sign-up still works without the tags.
  }
}

// A friend's referral code is 8 letters and numbers (0-9, a-f). Other ?ref= values, such as ?ref=insta, are just a source tag.
export const isReferralCode = (value: string) => /^[a-f0-9]{8}$/.test(value.trim().toLowerCase());
