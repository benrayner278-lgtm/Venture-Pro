const crypto = require('crypto');
const bcrypt = require('bcrypt');

const prisma = require('../lib/prisma');

const { cleanName, cleanEmail, cleanPhone, passwordError, stripInvisible } = require('../lib/accountFields');
const { setSessionCookie, clearSessionCookie } = require('../lib/sessionCookie');

const publicUser = (user) => ({
  id: user.id,
  email: user.email,
  name: user.name || '',
  emailVerified: user.emailVerified !== false,
  pendingEmail: user.pendingEmail || '',
  referralCode: user.referralCode || '',
  plan: user.plan,
  subscriptionStatus: user.subscriptionStatus,
  createdAt: user.createdAt,
  contact: user.contact || {},
});

// The business contact details. Each one is a short line of text; a blank line means it is not shown on the site.
const CONTACT_FIELDS = { email: 120, phone: 40, address: 300, hours: 200 };
const cleanContact = (value) => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'Enter your contact details' };
  const contact = {};
  for (const [key, max] of Object.entries(CONTACT_FIELDS)) {
    const raw = value[key];
    if (raw === undefined || raw === null || raw === '') {
      contact[key] = '';
      continue;
    }
    if (typeof raw !== 'string') return { error: 'Contact details must be text' };
    const text = stripInvisible(raw).trim();
    if (text.length > max) {
      const label = key === 'address' ? 'Address' : key === 'hours' ? 'Opening hours' : key === 'phone' ? 'Phone' : 'Email';
      return { error: `${label} must be ${max} characters or fewer` };
    }
    if ((key === 'address' || key === 'hours') && /[<>]/.test(text)) {
      return { error: 'Please remove < and > from the address and opening hours' };
    }
    contact[key] = text;
  }
  return { contact };
};

const updateContact = async (req, res) => {
  try {
    const cleaned = cleanContact(req.body?.contact);
    if (cleaned.error) return res.status(400).json({ error: cleaned.error });
    const { contact } = cleaned;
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
    if (!emailChanged) {
      const user = await prisma.user.update({ where: { id: req.userId }, data: { name } });
      return res.json({ user: publicUser(user) });
    }
    if (typeof req.body?.currentPassword !== 'string' || !(await bcrypt.compare(req.body.currentPassword, current.password))) {
      return res.status(400).json({ error: 'Enter your current password to change your email' });
    }
    const named = await prisma.user.update({ where: { id: req.userId }, data: { name } });
    const { sendPendingEmail, signSession } = require('./authController');
    const user = await sendPendingEmail(named, email, { bump: true });
    setSessionCookie(res, req, signSession(user));
    res.json({ user: publicUser(user), message: 'Check the new address for a confirmation link. This address stays until you confirm.' });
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

    const updated = await prisma.user.update({
      where: { id: user.id },
      data: { password: await bcrypt.hash(newPassword, 10), tokenVersion: { increment: 1 } },
    });
    const { signSession } = require('./authController');
    setSessionCookie(res, req, signSession(updated));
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
    clearSessionCookie(res, req);
    res.json({ message: 'Account deleted' });
  } catch (error) {
    console.error('Delete account error:', error);
    res.status(500).json({ error: 'Could not delete your account' });
  }
};

module.exports = { getAccount, updateAccount, updateContact, changePassword, deleteAccount };
