const crypto = require('crypto');
const bcrypt = require('bcrypt');

const prisma = require('../lib/prisma');

const { cleanName, cleanEmail, cleanPhone, passwordError } = require('../lib/accountFields');

const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name || '',
  emailVerified: user.emailVerified !== false,
  referralCode: user.referralCode || '',
  plan: user.plan,
  subscriptionStatus: user.subscriptionStatus,
  createdAt: user.createdAt,
  contact: user.contact || {},
});

// The business contact details. Each one is a short line of text; a blank line means it is not shown on the site.
const CONTACT_FIELDS = { email: 120, phone: 40, address: 300, hours: 200 };
const cleanContact = (value) => {
  if (!value || typeof value !== 'object') return null;
  return Object.fromEntries(
    Object.entries(CONTACT_FIELDS).map(([key, max]) => [key, String(value[key] ?? '').trim().slice(0, max)]),
  );
};

const updateContact = async (req, res) => {
  try {
    const contact = cleanContact(req.body?.contact);
    if (!contact) return res.status(400).json({ error: 'Enter your contact details' });
    if ((req.body?.contact?.address || '').length > 300) return res.status(400).json({ error: 'Address must be 300 characters or fewer' });
    if ((req.body?.contact?.hours || '').length > 200) return res.status(400).json({ error: 'Opening hours must be 200 characters or fewer' });
    if (contact.email && cleanEmail(contact.email).error) return res.status(400).json({ error: 'Please enter a valid contact email address' });
    if (contact.phone && cleanPhone(contact.phone).error) return res.status(400).json({ error: cleanPhone(contact.phone).error });
    const user = await prisma.user.update({ where: { id: req.userId }, data: { contact } });
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Update contact error:', error);
    res.status(500).json({ error: 'Could not save your contact details' });
  }
};

const findCaller = (req) => prisma.user.findUnique({ where: { id: req.userId } });

const getAccount = async (req, res) => {
  try {
    let user = await findCaller(req);
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (!user.referralCode) {
      user = await prisma.user.update({ where: { id: user.id }, data: { referralCode: crypto.randomBytes(4).toString('hex') } });
    }
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Get account error:', error);
    res.status(500).json({ error: 'Could not load your account' });
  }
};

const updateAccount = async (req, res) => {
  try {
    const nameResult = cleanName(req.body?.name, { required: true });
    if (nameResult.error) return res.status(400).json({ error: nameResult.error });
    const emailResult = cleanEmail(req.body?.email);
    if (emailResult.error) return res.status(400).json({ error: emailResult.error });
    const { email } = emailResult;
    const { name } = nameResult;

    const current = await findCaller(req);
    if (!current) return res.status(404).json({ error: 'Account not found' });
    const taken = await prisma.user.findFirst({ where: { email, NOT: { id: req.userId } } });
    if (taken) return res.status(400).json({ error: 'That email is already used by another account' });
    const emailChanged = email !== current.email;

    const user = await prisma.user.update({
      where: { id: req.userId },
      data: { name, email, ...(emailChanged ? { emailVerified: false, verifyTokenHash: null, verifyTokenExpiresAt: null } : {}) },
    });
    if (emailChanged) {
      const { sendVerification } = require('./authController');
      await sendVerification(user).catch((error) => console.error('Verification email error:', error));
    }
    res.json({ user: publicUser(user) });
  } catch (error) {
    console.error('Update account error:', error);
    res.status(500).json({ error: 'Could not save your details' });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return res.status(400).json({ error: 'Enter your current and new password' });
    }
    const weak = passwordError(newPassword);
    if (weak) return res.status(400).json({ error: weak });

    const user = await findCaller(req);
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (!(await bcrypt.compare(currentPassword, user.password))) {
      return res.status(400).json({ error: 'Your current password is not right' });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(newPassword, 10), tokenVersion: { increment: 1 } },
    });
    res.json({ message: 'Password changed' });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Could not change your password' });
  }
};

const deleteAccount = async (req, res) => {
  try {
    const { password } = req.body || {};
    if (typeof password !== 'string') return res.status(400).json({ error: 'Enter your password to delete your account' });

    const user = await findCaller(req);
    if (!user) return res.status(404).json({ error: 'Account not found' });
    if (!(await bcrypt.compare(password, user.password))) {
      return res.status(400).json({ error: 'Your password is not right' });
    }
    // Deleting while paid would leave the subscription billing with no account to manage it.
    if (user.subscriptionStatus !== 'inactive' && user.subscriptionStatus !== 'canceled') {
      return res.status(400).json({ error: 'Cancel your subscription on the Billing page before deleting your account' });
    }

    // Sites, projects and their content are removed with the account.
    await prisma.user.delete({ where: { id: user.id } });
    res.json({ message: 'Account deleted' });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({ error: 'Could not delete your account' });
  }
};

module.exports = { getAccount, updateAccount, updateContact, changePassword, deleteAccount };
