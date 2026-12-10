const crypto = require('crypto');
const prisma = require('./prisma');

const WINDOW_MS = 15 * 60 * 1000;
const TURNSTILE_AFTER = 20;

const ipHash = (ip) => crypto.createHash('sha256').update(String(ip || '')).digest('hex');

// Seconds to wait after this many failures from the same email and IP. Zero until the fifth failure.
const delaySeconds = (count) => (count >= 5 ? Math.min(15, 2 ** (count - 5)) : 0);

// Whether this login must wait, and whether this email needs a Turnstile check.
const loginGate = async (email, ip) => {
  const since = new Date(Date.now() - WINDOW_MS);
  const rows = await prisma.loginFailure.findMany({ where: { email, windowStart: { gte: since } } });
  const mine = rows.find((row) => row.ipHash === ipHash(ip));
  const total = rows.reduce((sum, row) => sum + row.count, 0);
  let retryAfter = 0;
  if (mine && mine.lastAt) {
    const wait = delaySeconds(mine.count);
    const elapsed = Math.floor((Date.now() - new Date(mine.lastAt).getTime()) / 1000);
    if (elapsed < wait) retryAfter = wait - elapsed;
  }
  return { retryAfter, turnstile: total >= TURNSTILE_AFTER };
};

const noteLoginFailure = async (email, ip) => {
  const hash = ipHash(ip);
  const since = new Date(Date.now() - WINDOW_MS);
  const existing = await prisma.loginFailure.findUnique({ where: { email_ipHash: { email, ipHash: hash } } });
  const fresh = !existing || existing.windowStart < since;
  if (fresh) {
    await prisma.loginFailure.upsert({
      where: { email_ipHash: { email, ipHash: hash } },
      create: { email, ipHash: hash, count: 1, windowStart: new Date(), lastAt: new Date() },
      update: { count: 1, windowStart: new Date(), lastAt: new Date() },
    });
    return;
  }
  await prisma.loginFailure.update({
    where: { email_ipHash: { email, ipHash: hash } },
    data: { count: { increment: 1 }, lastAt: new Date() },
  });
};

// A correct password, or a completed reset, clears every recent failure for that email.
const clearLoginFailures = async (email) => {
  await prisma.loginFailure.deleteMany({ where: { email } });
};

module.exports = { delaySeconds, loginGate, noteLoginFailure, clearLoginFailures, WINDOW_MS, TURNSTILE_AFTER };
