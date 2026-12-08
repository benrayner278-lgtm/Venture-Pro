const bcrypt = require('bcrypt');

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const PHONE_RE = /^[+0-9 ()-]{7,20}$/;

// A fixed hash so a login for an unknown email takes about as long as a real password check.
const DUMMY_HASH = bcrypt.hashSync('venture-pro-dummy-password', 8);

const COMMON_PASSWORDS = new Set(
  `password password1 password123 passw0rd 12345678 123456789 1234567890 qwerty qwerty123
  letmein welcome welcome1 iloveyou admin admin123 abc123 abcdefgh 11111111 00000000
  sunshine princess football baseball dragon monkey shadow michael jennifer trustno1
  venturepro venture-pro changeme secret password! 123456789a qwertyuiop`.split(/\s+/),
);

const cleanName = (value, { required = false } = {}) => {
  if (value === undefined || value === null || value === '') {
    return required ? { error: 'Please enter your name.' } : { name: '' };
  }
  if (typeof value !== 'string') return { error: 'Please enter your name.' };
  const name = value.trim();
  if (!name) return { error: 'Please enter your name.' };
  if (name.length > 100) return { error: 'Name must be under 100 characters' };
  if (/[<>]/.test(name)) return { error: 'Please enter your name without < or >.' };
  return { name };
};

const cleanEmail = (value) => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  if (!EMAIL_RE.test(email) || email.length > 254) return { error: 'Please enter a valid email address' };
  return { email };
};

const cleanPhone = (value) => {
  const phone = String(value ?? '').trim();
  if (!PHONE_RE.test(phone)) return { error: 'Enter a valid phone number, with the area code' };
  return { phone };
};

const passwordError = (password) => {
  if (typeof password !== 'string' || password.length > 128) return 'Password must be between 8 and 128 characters';
  const trimmed = password.trim();
  if (trimmed.length < 8) return 'Password must be at least 8 characters and not only spaces';
  // bcrypt only uses the first 72 bytes, so a longer password would not be the one the person typed.
  if (Buffer.byteLength(password) > 72) return 'Password must be 72 characters or fewer';
  if (COMMON_PASSWORDS.has(trimmed.toLowerCase())) return 'Choose a less common password';
  return '';
};

const passwordsMatch = (password, confirmPassword) => confirmPassword === password;

// Counts failed logins for an email, whether or not the account exists.
const failures = new Map();
const LOCK_AFTER = 10;
const LOCK_MS = 15 * 60 * 1000;

const loginLocked = (email) => {
  const row = failures.get(email);
  return Boolean(row && row.until > Date.now());
};

const noteLoginFailure = (email) => {
  const row = failures.get(email) || { count: 0, until: 0 };
  if (row.until && row.until <= Date.now()) {
    row.count = 0;
    row.until = 0;
  }
  row.count += 1;
  if (row.count >= LOCK_AFTER) row.until = Date.now() + LOCK_MS;
  failures.set(email, row);
};

const noteLoginSuccess = (email) => failures.delete(email);

module.exports = {
  EMAIL_RE,
  PHONE_RE,
  DUMMY_HASH,
  cleanName,
  cleanEmail,
  cleanPhone,
  passwordError,
  passwordsMatch,
  loginLocked,
  noteLoginFailure,
  noteLoginSuccess,
};
