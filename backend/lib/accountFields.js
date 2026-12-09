const bcrypt = require('bcrypt');

const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const PHONE_RE = /^\+?[0-9][0-9 ()-]{6,19}$/;
// Characters that are invisible, change the display order, or that Postgres rejects.
const INVISIBLE_RE = /[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

// A fixed hash so a login for an unknown email takes about as long as a real password check.
// Cost 10 matches the hashes stored for real accounts.
const DUMMY_HASH = bcrypt.hashSync('venture-pro-dummy-password', 10);

const stripInvisible = (value) => String(value).replace(INVISIBLE_RE, '');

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
  const name = stripInvisible(value).trim();
  if (!name) return { error: 'Please enter your name.' };
  if (name.length > 100) return { error: 'Name must be under 100 characters' };
  if (/[<>]/.test(name)) return { error: 'Please enter your name without < or >.' };
  return { name };
};

const cleanEmail = (value) => {
  const email = typeof value === 'string' ? value.trim().toLowerCase() : '';
  const parts = email.split('@');
  const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
  const [local, domain] = parts;
  const localOk = typeof local === 'string' && /^[a-z0-9](?:[a-z0-9._+-]{0,62}[a-z0-9])?$/.test(local) && !local.includes('..');
  const labels = typeof domain === 'string' ? domain.split('.') : [];
  const domainOk = labels.length >= 2 && !domain.includes('..') && labels.every((part) => label.test(part)) && labels[labels.length - 1].length >= 2;
  if (parts.length !== 2 || !localOk || !domainOk || email.length > 254 || !EMAIL_RE.test(email)) {
    return { error: 'Please enter a valid email address' };
  }
  return { email };
};

const cleanPhone = (value) => {
  if (typeof value !== 'string') return { error: 'Enter a valid phone number, with the area code' };
  const phone = stripInvisible(value).trim();
  const digits = (phone.match(/\d/g) || []).length;
  if (!PHONE_RE.test(phone) || digits < 7 || digits > 15) return { error: 'Enter a valid phone number, with the area code' };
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

// Failed attempts are counted per email and IP. A wrong password slows that caller down.
// It does not lock the real owner out when the attempts come from somewhere else.
const failures = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const failureKey = (email, ip) => `${email}|${ip || ''}`;

const loginDelay = (email, ip) => {
  const row = failures.get(failureKey(email, ip));
  if (!row || Date.now() - row.at > WINDOW_MS || row.count < 5) return 0;
  return Math.min(15000, 1000 * 2 ** (row.count - 5));
};

const noteLoginFailure = (email, ip) => {
  const key = failureKey(email, ip);
  const row = failures.get(key) || { count: 0, at: Date.now() };
  if (Date.now() - row.at > WINDOW_MS) row.count = 0;
  row.count += 1;
  row.at = Date.now();
  failures.set(key, row);
  if (failures.size > 5000) failures.delete(failures.keys().next().value);
};

const noteLoginSuccess = (email) => {
  for (const key of failures.keys()) {
    if (key.startsWith(`${email}|`)) failures.delete(key);
  }
};

module.exports = {
  EMAIL_RE,
  PHONE_RE,
  DUMMY_HASH,
  stripInvisible,
  cleanName,
  cleanEmail,
  cleanPhone,
  passwordError,
  passwordsMatch,
  loginDelay,
  noteLoginFailure,
  noteLoginSuccess,
};
