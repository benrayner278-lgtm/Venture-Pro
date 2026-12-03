const { PLANS, planKey, planKeyForAmount, PAID_ACCESS } = require('./plans');

const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);

// Extra credits when a plan goes up after this month's credits were already added.
// A lower plan adds nothing back, and a month that has not been granted yet is left for the normal monthly grant.
const upgradeCredits = (previousPlan, nextPlan, grantedFor, month) => {
  if (!nextPlan || grantedFor !== month) return 0;
  const previous = PLANS[planKey(previousPlan)].monthlyCredits;
  const next = PLANS[nextPlan].monthlyCredits;
  return Math.max(0, next - previous);
};

// What to store when Stripe sends a subscription. An unknown price never changes the plan.
const subscriptionChange = (user, { amount, status, subscriptionId, now } = {}) => {
  const statusValue = status || 'past_due';
  const data = { subscriptionStatus: statusValue };
  if (subscriptionId) data.stripeSubscriptionId = subscriptionId;

  let creditIncrease = 0;
  let unknownAmount = null;
  if (PAID_ACCESS.has(statusValue)) {
    const nextPlan = planKeyForAmount(amount);
    if (!nextPlan) {
      unknownAmount = amount ?? null;
    } else {
      data.plan = nextPlan;
      creditIncrease = upgradeCredits(user?.plan, nextPlan, user?.creditsGrantedFor, monthKey(now));
    }
  }

  return { data, creditIncrease, unknownAmount };
};

module.exports = { monthKey, upgradeCredits, subscriptionChange };
