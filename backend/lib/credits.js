const prisma = require('./prisma');
const { PLANS, accessPlanKey } = require('./plans');

// One credit balance covers everything. Each plan adds its monthly credits, and bought credits are added on top. Each credit is worth 15p.
const CREDIT_PRICE_PENCE = 15;
const MIN_CREDIT_PURCHASE = 10;
const MAX_CREDIT_PURCHASE = 1000;

// How many credits one action uses.
const CREDIT_COST = { chat: 1, logo: 4, websiteBuild: 12, websiteChange: 12 };

// How many credits one account can spend on AI in a UTC day. The free cap is never higher than the free monthly grant.
const DAILY_AI_CAP = { free: 60, lite: 120, standard: 280, premium: 500, business: 700, corporate: 1600 };
const CONFIRM_EMAIL = 'Confirm your email address before using the assistant. Open the link we sent you, or ask for a new one in Settings.';
const NO_CREDITS = 'You have no credits left. Top up from 15p each on the Billing page, or upgrade your plan. Your plan adds its credits again on the 1st.';
const DAILY_LIMIT = 'You have reached today’s limit for AI. It resets tomorrow. A higher plan raises the daily limit.';

// Adds the plan's monthly credits once per calendar month (UTC), the first time the account needs them.
// Unused credits carry over, so each month's grant is added to whatever is left. Returns the balance after the grant.
const grantPlanCredits = async (user) => {
  if (!user?.id) return 0;
  let verified = user.emailVerified;
  if (verified === undefined) {
    const row = await prisma.user.findUnique({ where: { id: user.id }, select: { emailVerified: true } });
    verified = row?.emailVerified;
  }
  // A new account gets its free credits only after the email is confirmed, so a bot cannot mint balances.
  if (verified === false) {
    const fresh = await prisma.user.findUnique({ where: { id: user.id }, select: { creditBalance: true } });
    return fresh?.creditBalance || 0;
  }
  const month = new Date().toISOString().slice(0, 7);
  if (user.creditsGrantedFor !== month) {
    const amount = PLANS[accessPlanKey(user)].monthlyCredits;
    // The month check is part of the update, so two requests at once cannot grant the same month twice.
    await prisma.user.updateMany({
      where: { id: user.id, OR: [{ creditsGrantedFor: null }, { creditsGrantedFor: { not: month } }] },
      data: { creditBalance: { increment: amount }, creditsGrantedFor: month },
    });
  }
  const fresh = await prisma.user.findUnique({ where: { id: user.id }, select: { creditBalance: true } });
  return fresh?.creditBalance || 0;
};

// Takes credits from the balance only if there are enough. Returns true when they were taken.
const spendCredits = async (userId, amount) => {
  const result = await prisma.user.updateMany({
    where: { id: userId, creditBalance: { gte: amount } },
    data: { creditBalance: { decrement: amount } },
  });
  return result.count === 1;
};

// Gives credits back, for example when the AI call failed after the credits were taken.
const refundCredits = async (userId, amount) => {
  await prisma.user.update({ where: { id: userId }, data: { creditBalance: { increment: amount } } });
};

// Takes credits before an AI call. Refuses unverified emails, an empty balance, and the daily cap.
const spendAiCredits = async (userId, amount) => {
  const day = new Date().toISOString().slice(0, 10);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerified: true, plan: true, subscriptionStatus: true, creditBalance: true },
  });
  if (!user) return { ok: false, status: 401, error: 'Sign in again.' };
  if (user.emailVerified === false) return { ok: false, status: 403, error: CONFIRM_EMAIL };
  const cap = DAILY_AI_CAP[accessPlanKey(user)] || DAILY_AI_CAP.free;
  const usage = await prisma.chatDailyUsage.findUnique({ where: { userId_day: { userId, day } } });
  if ((usage?.count || 0) + amount > cap) return { ok: false, status: 429, error: DAILY_LIMIT };
  if (!(await spendCredits(userId, amount))) return { ok: false, status: 429, error: NO_CREDITS };
  await prisma.chatDailyUsage.upsert({
    where: { userId_day: { userId, day } },
    create: { userId, day, count: amount },
    update: { count: { increment: amount } },
  });
  return { ok: true };
};

// Puts credits back when the AI call failed, including the day's count.
const refundAiCredits = async (userId, amount) => {
  if (!amount) return;
  await refundCredits(userId, amount);
  const day = new Date().toISOString().slice(0, 10);
  await prisma.chatDailyUsage.updateMany({
    where: { userId, day, count: { gte: amount } },
    data: { count: { decrement: amount } },
  });
};

// Adds the credits from a paid Checkout session. A repeat webhook for the same session adds nothing.
const fulfilCreditPurchase = async (session) => {
  const userId = session.metadata?.userId;
  const credits = Number(session.metadata?.credits);
  if (!userId || !Number.isInteger(credits) || credits < MIN_CREDIT_PURCHASE || credits > MAX_CREDIT_PURCHASE) return false;

  try {
    await prisma.$transaction([
      prisma.creditPurchase.create({
        data: { userId, stripeSessionId: session.id, credits, amountPence: session.amount_total || 0 },
      }),
      prisma.user.update({ where: { id: userId }, data: { creditBalance: { increment: credits } } }),
    ]);
    return true;
  } catch (error) {
    // P2002 means this session was already recorded, so there is nothing to add.
    if (error.code === 'P2002') return false;
    throw error;
  }
};

module.exports = {
  CREDIT_PRICE_PENCE,
  MIN_CREDIT_PURCHASE,
  MAX_CREDIT_PURCHASE,
  CREDIT_COST,
  DAILY_AI_CAP,
  NO_CREDITS,
  grantPlanCredits,
  spendCredits,
  spendAiCredits,
  refundCredits,
  refundAiCredits,
  fulfilCreditPurchase,
};
