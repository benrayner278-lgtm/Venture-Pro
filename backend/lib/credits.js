const prisma = require('./prisma');
const { PLANS, accessPlanKey } = require('./plans');

// One credit balance covers everything. Each plan adds its monthly credits, and bought credits are added on top.
// CREDIT_PRICE_PENCE is the value of one credit inside the app. Pack prices are the only bulk prices.
const CREDIT_PRICE_PENCE = 15;
const MIN_CREDIT_PURCHASE = 10;
const MAX_CREDIT_PURCHASE = 1000;

// The only packs that can be bought. Checkout and the webhook both read this list. The browser never sends a price.
const CREDIT_PACKS = [
  { id: 'pack100', credits: 100, amountPence: 1700, label: '100 credits' },
  { id: 'pack300', credits: 300, amountPence: 4500, label: '300 credits', popular: true },
  { id: 'pack1000', credits: 1000, amountPence: 13000, label: '1,000 credits', best: true },
];

const packById = (id) => CREDIT_PACKS.find((pack) => pack.id === id) || null;

// How many credits one action uses.
const CREDIT_COST = { chat: 1, logo: 4, websiteBuild: 12, websiteChange: 12 };

// How many credits one account can spend on AI in a UTC day. The free cap is never higher than the free monthly grant.
const DAILY_AI_CAP = { free: 60, lite: 120, standard: 280, premium: 500, business: 700, corporate: 1600 };
const CONFIRM_EMAIL = 'Confirm your email address before using the assistant. Open the link we sent you, or ask for a new one in Settings.';
const NO_CREDITS = 'You have no credits left. Top up from 13p each on the Billing page, or upgrade your plan. Your plan adds its credits again on the 1st.';
const DAILY_LIMIT = 'You have reached today’s limit for AI. It resets tomorrow. A higher plan raises the daily limit.';

// Plan credits left after a grant, capped at one month. Bought credits are kept in full.
// `purchased` is never left higher than the balance.
const nextGrant = (balance, purchased, monthly) => {
  const safeBalance = Math.max(0, Number(balance) || 0);
  const bought = Math.min(Math.max(0, Number(purchased) || 0), safeBalance);
  const carried = Math.min(Math.max(safeBalance - bought, 0), monthly);
  return { balance: carried + monthly + bought, purchased: bought };
};

// Spends plan credits first. Returns null when the balance cannot cover the amount.
const spendSplit = (balance, purchased, amount) => {
  if (!Number.isInteger(amount) || amount <= 0 || balance < amount) return null;
  const bought = Math.min(Math.max(0, purchased), balance);
  const fromPurchased = Math.max(0, amount - (balance - bought));
  return { balance: balance - amount, purchased: bought - fromPurchased, fromPurchased };
};

// Adds the plan's monthly credits once per calendar month (UTC), the first time the account needs them.
// Unused plan credits carry for one month. Bought credits are left as they are. Returns the balance after the grant.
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
    // The formula matches nextGrant: carry is capped at one month, and purchased credits are not reduced.
    await prisma.$executeRaw`
      UPDATE "users"
      SET
        "purchasedCredits" = LEAST(GREATEST("purchasedCredits", 0), "creditBalance"),
        "creditBalance" = LEAST(
            GREATEST("creditBalance" - LEAST(GREATEST("purchasedCredits", 0), "creditBalance"), 0),
            ${amount}
          ) + ${amount} + LEAST(GREATEST("purchasedCredits", 0), "creditBalance"),
        "creditsGrantedFor" = ${month}
      WHERE "id" = ${user.id}
        AND ("creditsGrantedFor" IS NULL OR "creditsGrantedFor" <> ${month})
    `;
  }
  const fresh = await prisma.user.findUnique({ where: { id: user.id }, select: { creditBalance: true } });
  return fresh?.creditBalance || 0;
};

// Takes credits from the balance only if there are enough. Plan credits go first.
// Returns { ok, fromPurchased } so a refund can put bought credits back as bought credits.
const spendCredits = async (userId, amount) => {
  const rows = await prisma.$queryRaw`
    WITH old AS (
      SELECT "id", "creditBalance", LEAST(GREATEST("purchasedCredits", 0), "creditBalance") AS bought
      FROM "users"
      WHERE "id" = ${userId}
      FOR UPDATE
    )
    UPDATE "users" AS u
    SET
      "creditBalance" = old."creditBalance" - ${amount},
      "purchasedCredits" = old.bought - GREATEST(0, ${amount} - (old."creditBalance" - old.bought))
    FROM old
    WHERE u."id" = old."id" AND old."creditBalance" >= ${amount}
    RETURNING (old.bought - u."purchasedCredits") AS "fromPurchased"
  `;
  if (!rows.length) return { ok: false, fromPurchased: 0 };
  return { ok: true, fromPurchased: Number(rows[0].fromPurchased) || 0 };
};

// Gives credits back, for example when the AI call failed after the credits were taken.
// fromPurchased is the part of `amount` that came out of bought credits. The rest goes back as plan credits.
const refundCredits = async (userId, amount, fromPurchased = 0) => {
  const bought = Math.max(0, Math.min(amount, Number(fromPurchased) || 0));
  await prisma.user.update({
    where: { id: userId },
    data: { creditBalance: { increment: amount }, purchasedCredits: { increment: bought } },
  });
};

// Takes credits before an AI call. Refuses unverified emails, an empty balance, and the daily cap.
const dailyCapFor = (user) => {
  const planKey = accessPlanKey(user);
  if (planKey === 'free' && user?.purchasedCredits > 0) return DAILY_AI_CAP.lite;
  return DAILY_AI_CAP[planKey] || DAILY_AI_CAP.free;
};

const spendAiCredits = async (userId, amount) => {
  const day = new Date().toISOString().slice(0, 10);
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { emailVerified: true, plan: true, subscriptionStatus: true, creditBalance: true, purchasedCredits: true },
  });
  if (!user) return { ok: false, status: 401, error: 'Sign in again.' };
  if (user.emailVerified === false) return { ok: false, status: 403, error: CONFIRM_EMAIL };
  const cap = dailyCapFor(user);
  const usage = await prisma.chatDailyUsage.findUnique({ where: { userId_day: { userId, day } } });
  if ((usage?.count || 0) + amount > cap) return { ok: false, status: 429, error: DAILY_LIMIT };
  const taken = await spendCredits(userId, amount);
  if (!taken.ok) return { ok: false, status: 429, error: NO_CREDITS };
  await prisma.chatDailyUsage.upsert({
    where: { userId_day: { userId, day } },
    create: { userId, day, count: amount },
    update: { count: { increment: amount } },
  });
  return { ok: true, fromPurchased: taken.fromPurchased };
};

// Puts credits back when the AI call failed, including the day's count.
const refundAiCredits = async (userId, amount, fromPurchased = 0) => {
  if (!amount) return;
  await refundCredits(userId, amount, fromPurchased);
  const day = new Date().toISOString().slice(0, 10);
  await prisma.chatDailyUsage.updateMany({
    where: { userId, day, count: { gte: amount } },
    data: { count: { decrement: amount } },
  });
};

// Adds bought credits to the balance and to the bought-credit count, so a later monthly cap cannot take them.
const addBoughtCredits = async (userId, credits) => {
  await prisma.user.update({
    where: { id: userId },
    data: { creditBalance: { increment: credits }, purchasedCredits: { increment: credits } },
  });
};

// Adds the credits from a paid Checkout session. The pack is read here, not from a price the browser sent.
// A repeat webhook for the same session adds nothing.
const fulfilCreditPurchase = async (session) => {
  const userId = session.metadata?.userId;
  const pack = packById(session.metadata?.packId);
  if (!userId || !pack) return false;
  if (typeof session.amount_subtotal === 'number' && session.amount_subtotal !== pack.amountPence) return false;

  try {
    await prisma.$transaction([
      prisma.creditPurchase.create({
        data: { userId, stripeSessionId: session.id, credits: pack.credits, amountPence: session.amount_total || pack.amountPence },
      }),
      prisma.user.update({
        where: { id: userId },
        data: { creditBalance: { increment: pack.credits }, purchasedCredits: { increment: pack.credits } },
      }),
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
  CREDIT_PACKS,
  packById,
  CREDIT_COST,
  DAILY_AI_CAP,
  NO_CREDITS,
  nextGrant,
  spendSplit,
  dailyCapFor,
  grantPlanCredits,
  spendCredits,
  spendAiCredits,
  refundCredits,
  refundAiCredits,
  addBoughtCredits,
  fulfilCreditPurchase,
};
