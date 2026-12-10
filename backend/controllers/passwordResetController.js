const crypto = require('crypto');
const bcrypt = require('bcrypt');

const prisma = require('../lib/prisma');
const { sendEmail, ACCOUNTS_FROM } = require('../lib/email');

const { cleanEmail, passwordError, passwordsMatch } = require('../lib/accountFields');
const { clearLoginFailures } = require('../lib/loginFailures');
const RESET_MS = 60 * 60 * 1000;
const SENT_MESSAGE = 'If an account exists for that email, we have sent a link to reset the password.';

const hashToken = (token) => crypto.createHash('sha256').update(token).digest('hex');

// Always gives the same answer, so the form cannot show which emails have an account.
const requestReset = async (req, res) => {
  const emailResult = cleanEmail(req.body?.email);
  if (emailResult.error) return res.status(400).json({ error: emailResult.error });
  const { email } = emailResult;
  try {
    if (email) {
      const user = await prisma.user.findUnique({ where: { email } });
      if (user) {
        const token = crypto.randomBytes(32).toString('base64url');
        await prisma.user.update({
          where: { id: user.id },
          data: { resetTokenHash: hashToken(token), resetTokenExpiresAt: new Date(Date.now() + RESET_MS) },
        });
        const origin = (process.env.FRONTEND_URL || 'https://www.venture-pro.io').split(',')[0].trim();
        const link = `${origin}/reset-password?token=${token}`;
        // The reply goes out before the email is sent, so a real address is not slower than an unknown one.
        sendEmail({
          from: ACCOUNTS_FROM,
          to: email,
          subject: 'Reset your Venture-Pro password',
          text: `Someone asked to reset the password for your Venture-Pro account.\n\nTo choose a new password, open this link within the next hour:\n${link}\n\nIf you did not ask for this, you can ignore this email and your password will stay the same.`,
        }).catch((error) => console.error('Password reset email error:', error));
      }
    }
  } catch (error) {
    console.error('Password reset request error:', error);
  }
  res.json({ message: SENT_MESSAGE });
};

const resetPassword = async (req, res) => {
  try {
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const password = req.body?.password;
    const weak = passwordError(password);
    if (weak) return res.status(400).json({ error: weak });
    if (!passwordsMatch(password, req.body?.confirmPassword)) {
      return res.status(400).json({ error: 'The two passwords do not match.' });
    }

    const user = token
      ? await prisma.user.findFirst({ where: { resetTokenHash: hashToken(token), resetTokenExpiresAt: { gt: new Date() } } })
      : null;
    if (!user) {
      return res.status(400).json({ error: 'This reset link has expired or has already been used. Ask for a new one.' });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(password, 10), resetTokenHash: null, resetTokenExpiresAt: null, tokenVersion: { increment: 1 } },
    });
    await clearLoginFailures(user.email);
    res.json({ message: 'Your password has been changed. You can sign in now.' });
  } catch (error) {
    console.error('Password reset error:', error);
    res.status(500).json({ error: 'Could not reset the password' });
  }
};

const validateReset = async (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : '';
  const user = token
    ? await prisma.user.findFirst({
        where: { resetTokenHash: hashToken(token), resetTokenExpiresAt: { gt: new Date() } },
        select: { id: true },
      })
    : null;
  res.json({ valid: Boolean(user) });
};

module.exports = { requestReset, resetPassword, validateReset };
