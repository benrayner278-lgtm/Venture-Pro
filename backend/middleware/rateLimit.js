const { rateLimit } = require('express-rate-limit');

const emailKey = (req) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return `${req.ip}:${email}`;
};
const limited = (windowMs, limit, keyGenerator) =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    message: { error: 'Too many attempts, please try again later' },
  });

// Separate buckets so one busy office network does not lock every account, and one account cannot be guessed from many IPs without a per-email cap.
const loginLimiter = limited(15 * 60 * 1000, 10, emailKey);
const signupLimiter = limited(60 * 60 * 1000, 5);
const forgotLimiter = limited(60 * 60 * 1000, 5, emailKey);
const resetLimiter = limited(15 * 60 * 1000, 10);

// AI endpoints: 30 requests per minute per user (falls back to IP)
const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => (req.userId ? `user:${req.userId}` : req.ip),
  message: { error: 'Too many requests, please slow down' },
});

module.exports = { loginLimiter, signupLimiter, forgotLimiter, resetLimiter, aiLimiter };
