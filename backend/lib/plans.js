// The plan list, shared by checkout, billing, site publishing, bookings and chat limits.
// Prices are in pence (GBP). Keep the descriptions in step with the landing page (frontend/app/page.tsx).
const PLANS = {
  free: {
    name: 'Free',
    price: 0,
    interval: 'month',
    summary: 'Try the builder, the chatbot and the logo maker before you pay.',
    sites: 0,
    mailboxes: 0,
    monthlyCredits: 60,
    portfolio: false,
    booking: false,
    features: [
      '60 credits a month, after you confirm your email',
      'Enough for one website build and a few changes',
      'Unused plan credits roll over for one month. Bought credits never expire.',
      'AI website designs and previews',
      'AI logo builder',
      'A business plan from the assistant',
      'No business email addresses',
      'Publishing a website needs a paid plan',
    ],
  },
  // The key is "lite", not "starter". Older accounts stored "starter" for what is now Standard.
  lite: {
    name: 'Starter',
    price: 1299,
    interval: 'month',
    summary: 'Publish one website. The Made with Venture-Pro link stays, unless you add the hide-link option.',
    sites: 1,
    mailboxes: 0,
    monthlyCredits: 300,
    portfolio: false,
    booking: false,
    features: [
      '300 credits a month',
      'Publish 1 live website',
      'The Made with Venture-Pro link stays on the page',
      'Hide that link for £4.99 a month',
      'No business email address',
      'AI website design and the logo builder',
    ],
  },
  standard: {
    name: 'Standard',
    price: 2999,
    interval: 'month',
    summary: 'Your business online, with one live website.',
    sites: 1,
    mailboxes: 1,
    monthlyCredits: 840,
    portfolio: false,
    booking: false,
    features: [
      '840 credits a month: about 70 website changes or 840 chatbot messages',
      'Unused plan credits roll over for one month. Bought credits never expire.',
      'Publish 1 live website on your own address',
      '1 business email address',
      'AI website design, with fonts, colours and style controls',
      'AI logo builder',
      'A business plan from the assistant',
      'Extra credits from 13p each: 1 per chat message, 12 per website change',
    ],
  },
  premium: {
    name: 'Premium',
    price: 4499,
    interval: 'month',
    summary: 'Everything in Standard, plus a portfolio to show your work.',
    sites: 1,
    mailboxes: 3,
    monthlyCredits: 1530,
    portfolio: true,
    booking: true,
    features: [
      '1,530 credits a month: about 127 website changes or 1,530 chatbot messages',
      'Unused plan credits roll over for one month. Bought credits never expire.',
      'Publish 1 live website',
      '3 business email addresses',
      'Portfolio maker with photo uploads',
      'Online booking and card payments on your website',
      'Extra credits from 13p each: 1 per chat message, 12 per website change',
      'Everything in Standard',
    ],
  },
  business: {
    name: 'Business',
    price: 5999,
    interval: 'month',
    summary: 'Run up to three live websites.',
    sites: 3,
    mailboxes: 5,
    monthlyCredits: 2070,
    portfolio: true,
    booking: true,
    features: [
      '2,070 credits a month: about 172 website changes or 2,070 chatbot messages',
      'Unused plan credits roll over for one month. Bought credits never expire.',
      'Publish up to 3 live websites',
      '5 business email addresses',
      'Extra credits from 13p each: 1 per chat message, 12 per website change',
      'Everything in Premium',
    ],
  },
  corporate: {
    name: 'Corporate',
    price: 11999,
    interval: 'month',
    summary: 'For teams and brands that need five websites.',
    sites: 5,
    mailboxes: 10,
    monthlyCredits: 4800,
    portfolio: true,
    booking: true,
    features: [
      '4,800 credits a month: about 400 website changes or 4,800 chatbot messages',
      'Unused plan credits roll over for one month. Bought credits never expire.',
      'Up to 5 live websites',
      '10 business email addresses',
      'Online booking on every website',
      'Extra credits from 13p each: 1 per chat message, 12 per website change',
      'Everything in Business',
    ],
  },
};

// Plans a customer can buy. Free is not bought.
const PAID_PLANS = Object.fromEntries(Object.entries(PLANS).filter(([, plan]) => plan.price > 0));

// Names used before the rename. Existing accounts still store these.
const LEGACY_PLAN_KEYS = { starter: 'standard', professional: 'premium', enterprise: 'corporate' };

// Subscriptions bought before the rename were charged these amounts (US cents), so the webhook still recognises them.
// The 2999 amount is the same as the new Standard price, so it is already matched above.
// Corporate subscriptions bought at the old £179.99 price keep that amount until they change plan.
const LEGACY_PRICE_KEYS = { 7999: 'premium', 19999: 'corporate', 17999: 'corporate' };

// Turns any stored plan name into a current plan key. Unknown names count as Free.
const planKey = (plan) => {
  const key = LEGACY_PLAN_KEYS[plan] || plan;
  return PLANS[key] ? key : 'free';
};

// Finds the plan key for a Stripe subscription amount in pence or legacy cents.
// A year is ten months' money: two months free. The webhook recognises both the monthly and the yearly amount.
const yearlyAmount = (monthlyPence) => monthlyPence * 10;

const planKeyForAmount = (amount) => {
  const match = Object.keys(PAID_PLANS).find((key) => PAID_PLANS[key].price === amount || yearlyAmount(PAID_PLANS[key].price) === amount);
  return match || LEGACY_PRICE_KEYS[amount] || null;
};

// Stripe statuses that still include the paid features. Anything else, including a failed payment, does not.
const PAID_ACCESS = new Set(['active', 'trialing']);

// The plan whose limits apply right now. A stored paid plan counts only while the subscription is active.
// Free pages always keep the Made with Venture-Pro link. Starter keeps it unless the hide-link add-on is active.
// Standard and above remove it. A string is treated as the plan key, which keeps the Starter link.
const showsBadge = (userOrKey) => {
  const key = typeof userOrKey === 'string' ? userOrKey : accessPlanKey(userOrKey);
  if (key === 'free') return true;
  if (key !== 'lite') return false;
  return typeof userOrKey === 'string' ? true : userOrKey?.badgeRemoved !== true;
};

// A separate monthly subscription for Starter. Its price must not match any plan price.
const BADGE_ADDON = { price: 499, name: 'Hide the Made with Venture-Pro link' };

const accessPlanKey = (user) => {
  const key = planKey(user?.plan);
  if (key === 'free') return 'free';
  return PAID_ACCESS.has(user?.subscriptionStatus) ? key : 'free';
};

module.exports = { PLANS, PAID_PLANS, planKey, planKeyForAmount, yearlyAmount, accessPlanKey, showsBadge, PAID_ACCESS, BADGE_ADDON };
