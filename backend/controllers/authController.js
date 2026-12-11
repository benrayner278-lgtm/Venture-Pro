const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const prisma = require('../lib/prisma');
const { sendEmail, ACCOUNTS_FROM } = require('../lib/email');
const { verify: verifyTurnstile, siteKey } = require('../lib/turnstile');
const { loginGate, noteLoginFailure, clearLoginFailures } = require('../lib/loginFailures');
const {
  DUMMY_HASH,
  cleanName,
  cleanEmail,
  passwordError,
  passwordsMatch,
  cleanAttribution,
} = require('../lib/accountFields');
const { setSessionCookie, clearSessionCookie } = require('../lib/sessionCookie');

const signSession = (user) =>
  jwt.sign({ email: user.email, userId: user.id, tokenVersion: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '7d',
    algorithm: 'HS256',
  });

const LOGIN_ERROR = 'Incorrect email or password.';
const SIGNUP_MESSAGE = 'Check your email to finish creating your account.';
const VERIFY_MS = 24 * 60 * 60 * 1000;
const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

const sendVerification = async (user) => {
  const token = crypto.randomBytes(32).toString('base64url');
  await prisma.user.update({
    where: { id: user.id },
    data: { verifyTokenHash: hashToken(token), verifyTokenExpiresAt: new Date(Date.now() + VERIFY_MS) },
  });
  const origin = (process.env.FRONTEND_URL || 'https://www.venture-pro.io').split(',')[0].trim();
  await sendEmail({
    from: ACCOUNTS_FROM,
    to: user.email,
    subject: 'Confirm your Venture-Pro email',
    text: `Confirm this email address for your Venture-Pro account by opening this link within 24 hours:\n${origin}/verify-email?token=${token}\n\nIf you did not create an account, you can ignore this email.`,
  });
};

// Signup
const signup = async (req, res) => {
  try {
    const { password, confirmPassword } = req.body || {};
    const emailResult = cleanEmail(req.body?.email);
    if (emailResult.error) return res.status(400).json({ error: emailResult.error });
    const nameResult = cleanName(req.body?.name, { required: true });
    if (nameResult.error) return res.status(400).json({ error: nameResult.error });
    const weak = passwordError(password);
    if (weak) return res.status(400).json({ error: weak });
    if (!passwordsMatch(password, confirmPassword)) {
      return res.status(400).json({ error: 'The two passwords do not match.' });
    }
    const { email } = emailResult;
    if (!(await verifyTurnstile(req.body?.turnstileToken, req.ip))) {
      return res.status(400).json({ error: 'Confirm you are a person, then try again.' });
    }
    const referralCode = typeof req.body?.referralCode === 'string' ? req.body.referralCode.trim().toLowerCase() : '';
    if (referralCode && !/^[a-f0-9]{8}$/.test(referralCode)) {
      return res.status(400).json({ error: 'That referral code is not valid' });
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      await bcrypt.hash(password, 10);
      const origin = (process.env.FRONTEND_URL || 'https://www.venture-pro.io').split(',')[0].trim();
      sendEmail({
        from: ACCOUNTS_FROM,
        to: email,
        subject: 'Someone tried to create a Venture-Pro account',
        text: `Someone tried to sign up to Venture-Pro with this email address.\n\nIf that was you, sign in at ${origin}/login. If it was not, you can ignore this email.`,
      }).catch((error) => console.error('Signup notice error:', error));
      return res.json({ message: SIGNUP_MESSAGE });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const referrer = referralCode
      ? await prisma.user.findUnique({ where: { referralCode }, select: { id: true, email: true } })
      : null;
    const user = await prisma.user.create({
      data: {
        email,
        password: hashedPassword,
        name: nameResult.name,
        plan: 'free',
        subscriptionStatus: 'inactive',
        emailVerified: false,
        referralCode: crypto.randomBytes(4).toString('hex'),
        referredById: referrer && referrer.email !== email ? referrer.id : null,
        // Where they came from (for example ?ref=insta or utm_source=instagram), so we can see which posts bring paying customers.
        ...cleanAttribution(req.body?.attribution),
      },
    });
    try {
      await sendVerification(user);
    } catch (error) {
      console.error('Verification email error:', error);
    }

    setSessionCookie(res, req, signSession(user));
    res.json({
      user: { id: user.id, email: user.email, name: user.name },
      message: SIGNUP_MESSAGE,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Signup failed' });
  }
};

// Login
const login = async (req, res) => {
  try {
    const { password } = req.body || {};
    const emailResult = cleanEmail(req.body?.email);
    if (emailResult.error || typeof password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const { email } = emailResult;
    const gate = await loginGate(email, req.ip);
    if (gate.retryAfter > 0) {
      res.set('Retry-After', String(gate.retryAfter));
      return res.status(429).json({ error: 'Too many attempts, try again shortly' });
    }
    if (gate.turnstile) {
      const human = await verifyTurnstile(req.body?.turnstileToken, req.ip);
      if (!human) {
        return res.status(403).json({
          error: 'Please confirm you are a person and try again.',
          turnstile: true,
          siteKey: siteKey(),
        });
      }
    }

    const user = await prisma.user.findUnique({ where: { email } });
    const isPasswordValid = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
    if (!user || !isPasswordValid) {
      await noteLoginFailure(email, req.ip);
      return res.status(401).json({ error: LOGIN_ERROR });
    }
    await clearLoginFailures(email);

    setSessionCookie(res, req, signSession(user));
    res.json({
      user: { id: user.id, email: user.email, name: user.name },
      message: 'Login successful',
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Login failed' });
  }
};

const verifyEmail = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const hash = token ? hashToken(token) : '';
    const user = hash
      ? await prisma.user.findFirst({ where: { verifyTokenHash: hash, verifyTokenExpiresAt: { gt: new Date() } } })
      : null;
    if (user) {
      await prisma.user.update({
        where: { id: user.id },
        data: { emailVerified: true, verifyTokenHash: null, verifyTokenExpiresAt: null },
      });
      return res.json({ message: 'Your email is confirmed.' });
    }
    const pending = hash
      ? await prisma.user.findFirst({ where: { pendingEmailTokenHash: hash, pendingEmailExpiresAt: { gt: new Date() } } })
      : null;
    if (!pending?.pendingEmail) return res.status(400).json({ error: 'This link has expired or is invalid. Ask for a new one in Settings.' });
    const taken = await prisma.user.findFirst({ where: { email: pending.pendingEmail, NOT: { id: pending.id } } });
    if (taken) return res.status(400).json({ error: 'That email is already used by another account' });
    await prisma.user.update({
      where: { id: pending.id },
      data: {
        email: pending.pendingEmail,
        emailVerified: true,
        pendingEmail: null,
        pendingEmailTokenHash: null,
        pendingEmailExpiresAt: null,
        verifyTokenHash: null,
        verifyTokenExpiresAt: null,
      },
    });
    res.json({ message: 'Your email is confirmed.' });
  } catch (error) {
    console.error('Verify email error:', error);
    res.status(500).json({ error: 'Could not confirm your email' });
  }
};

const resendVerification = async (req, res) => {
  try {
    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (user.pendingEmail) {
      await sendPendingEmail(user, user.pendingEmail);
      return res.json({ message: 'If the address can receive mail, a new link is on its way.' });
    }
    if (user.emailVerified) return res.json({ message: 'This email is already confirmed.' });
    await sendVerification(user);
    res.json({ message: 'If the address can receive mail, a new link is on its way.' });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Could not send the confirmation email' });
  }
};

// Stores the new address until the owner opens the link. The current address keeps working until then.
const sendPendingEmail = async (user, nextEmail, { bump = false } = {}) => {
  const token = crypto.randomBytes(32).toString('base64url');
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      pendingEmail: nextEmail,
      pendingEmailTokenHash: hashToken(token),
      pendingEmailExpiresAt: new Date(Date.now() + VERIFY_MS),
      ...(bump ? { tokenVersion: { increment: 1 } } : {}),
    },
  });
  const origin = (process.env.FRONTEND_URL || 'https://www.venture-pro.io').split(',')[0].trim();
  await sendEmail({
    from: ACCOUNTS_FROM,
    to: nextEmail,
    subject: 'Confirm your new Venture-Pro email',
    text: `Confirm this new email address for your Venture-Pro account by opening this link within 24 hours:\n${origin}/verify-email?token=${token}\n\nUntil you do, your account stays on ${user.email}.`,
  });
  sendEmail({
    from: ACCOUNTS_FROM,
    to: user.email,
    subject: 'Your Venture-Pro email is being changed',
    text: `Someone asked to change the email on your Venture-Pro account to ${nextEmail}.\n\nIf this was you, open the link sent to that address. If it was not, change your password from Settings.`,
  }).catch((error) => console.error('Email change notice error:', error));
  return updated;
};

const logout = async (req, res) => {
  if (req.userId) {
    await prisma.user.update({ where: { id: req.userId }, data: { tokenVersion: { increment: 1 } } }).catch((error) => {
      console.error('Logout token update error:', error.message);
    });
  }
  clearSessionCookie(res, req);
  res.json({ message: 'Signed out' });
};

module.exports = { signup, login, logout, verifyEmail, resendVerification, sendVerification, sendPendingEmail, signSession };