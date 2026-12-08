const crypto = require('crypto');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');

const prisma = require('../lib/prisma');
const { sendEmail, ACCOUNTS_FROM } = require('../lib/email');
const { verify: verifyTurnstile } = require('../lib/turnstile');
const {
  DUMMY_HASH,
  cleanName,
  cleanEmail,
  passwordError,
  passwordsMatch,
  loginLocked,
  noteLoginFailure,
  noteLoginSuccess,
} = require('../lib/accountFields');

const signSession = (user) =>
  jwt.sign({ email: user.email, userId: user.id, tokenVersion: user.tokenVersion || 0 }, process.env.JWT_SECRET, {
    expiresIn: '7d',
    algorithm: 'HS256',
  });

const LOGIN_ERROR = 'Incorrect email or password.';
const SIGNUP_EXISTS = 'An account could not be created with those details. If you already have an account, sign in.';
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
      return res.status(400).json({ error: SIGNUP_EXISTS });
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
      },
    });
    try {
      await sendVerification(user);
    } catch (error) {
      console.error('Verification email error:', error);
    }

    // Create JWT token
    const token = signSession(user);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      token,
      message: 'Signup successful',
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
    if (loginLocked(email)) {
      return res.status(429).json({ error: 'Too many attempts. Try again in 15 minutes.' });
    }

    const user = await prisma.user.findUnique({ where: { email } });
    const isPasswordValid = await bcrypt.compare(password, user ? user.password : DUMMY_HASH);
    if (!user || !isPasswordValid) {
      noteLoginFailure(email);
      return res.status(401).json({ error: LOGIN_ERROR });
    }
    noteLoginSuccess(email);

    // Create JWT token
    const token = signSession(user);

    res.json({
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
      },
      token,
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
    const user = token
      ? await prisma.user.findFirst({ where: { verifyTokenHash: hashToken(token), verifyTokenExpiresAt: { gt: new Date() } } })
      : null;
    if (!user) return res.status(400).json({ error: 'This link has expired or is invalid. Ask for a new one in Settings.' });
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, verifyTokenHash: null, verifyTokenExpiresAt: null },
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
    if (user.emailVerified) return res.json({ message: 'This email is already confirmed.' });
    await sendVerification(user);
    res.json({ message: 'If the address can receive mail, a new link is on its way.' });
  } catch (error) {
    console.error('Resend verification error:', error);
    res.status(500).json({ error: 'Could not send the confirmation email' });
  }
};

module.exports = { signup, login, verifyEmail, resendVerification, sendVerification };