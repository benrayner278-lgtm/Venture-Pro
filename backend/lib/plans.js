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
    chatPerDay: 5,
    tweaksPerMonth: 5,
    portfolio: false,
    booking: false,
    features: [
      '5 chatbot messages a day',
      '5 website changes a month',
      'AI website designs and previews',
      'AI logo builder',
      'Business plan, email and legal templates',
      'No business email addresses',
      'Publishing a website needs a paid plan',
    ],
  },
  standard: {
    name: 'Standard',
    price: 2999,
    interval: 'month',
    summary: 'Your business online, with one live website.',
    sites: 1,
    mailboxes: 1,
    chatPerDay: 20,
    tweaksPerMonth: 20,
    portfolio: false,
    booking: false,
    features: [
      '20 chatbot messages a day',
      '20 website changes a month',
      'Publish 1 live website on your own address',
      '1 business email address',
      'AI website design, with fonts, colours and style controls',
      'AI logo builder',
      'Business plan, email and legal templates',
      'Extra credits from 15p each: 1 per chat message, 12 per website change',
      'Credits cover chat messages and website changes once your allowance runs out',
    ],
  },
  premium: {
    name: 'Premium',
    price: 4499,
    interval: 'month',
    summary: 'Everything in Standard, plus a portfolio to show your work.',
    sites: 1,
    mailboxes: 3,
    chatPerDay: 35,
    tweaksPerMonth: 40,
    portfolio: true,
    booking: true,
    features: [
      '35 chatbot messages a day',
      '40 website changes a month',
      'Publish 1 live website',
      '3 business email addresses',
      'Portfolio maker with photo uploads',
      'Online booking and card payments on your website',
      'Extra credits from 15p each: 1 per chat message, 12 per website change',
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
    chatPerDay: 45,
    tweaksPerMonth: 60,
    portfolio: true,
    booking: true,
    features: [
      '45 chatbot messages a day',
      '60 website changes a month',
      'Publish up to 3 live websites',
      '5 business email addresses',
      'Extra credits from 15p each: 1 per chat message, 12 per website change',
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
    chatPerDay: 100,
    tweaksPerMonth: 150,
    portfolio: true,
    booking: true,
    features: [
      'Up to 5 live websites',
      '100 chatbot messages a day',
      '150 website changes a month',
      '10 business email addresses',
      'Online booking on every website',
      'No "Made with Venture-Pro" line on your websites',
      'Extra credits from 15p each: 1 per chat message, 12 per website change',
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
const planKeyForAmount = (amount) => {
  const match = Object.keys(PAID_PLANS).find((key) => PAID_PLANS[key].price === amount);
  return match || LEGACY_PRICE_KEYS[amount] || null;
};

// Published sites show a small "Made with Venture-Pro" line, except on the top plan, which can remove it.
const BRANDING_REMOVED_ON = ['corporate'];
const brandingOn = (plan) => !BRANDING_REMOVED_ON.includes(planKey(plan));

module.exports = { PLANS, PAID_PLANS, planKey, planKeyForAmount, brandingOn };
