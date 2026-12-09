// Shared checks for the text and files the browser sends.
// A bad value throws an error marked `expose`, so the handler can send its message back as a 400.

const badRequest = (message) => Object.assign(new Error(message), { expose: true, status: 400 });

// Returns the trimmed text, or '' when the field is left empty. Throws when the value is not text, is too long,
// or is missing while `required` is set. Control characters are removed; newlines and tabs are kept.
const textField = (value, label, max, { required = false } = {}) => {
  if (value === undefined || value === null) {
    if (required) throw badRequest(`${label} is required`);
    return '';
  }
  if (typeof value !== 'string') throw badRequest(`${label} must be text`);
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '').trim();
  if (cleaned.length > max) throw badRequest(`${label} must be ${max} characters or fewer`);
  if (required && !cleaned) throw badRequest(`${label} is required`);
  return cleaned;
};

// Sends the 400 message for a badRequest error, or a generic 500 for anything else.
const sendError = (res, error, fallback) => {
  if (error && error.expose) return res.status(error.status || 400).json({ error: error.message });
  return res.status(500).json({ error: fallback });
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

// An optional id. An empty value is allowed. Anything else must be a UUID.
const idField = (value, label) => {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || !UUID_RE.test(value)) throw badRequest(`${label} is not valid`);
  return value;
};

// A whole number inside a range. Strings of digits are accepted. Decimals and scientific notation are not.
const intField = (value, label, min, max) => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^-?\d+$/.test(text)) throw badRequest(`${label} must be a whole number from ${min} to ${max}`);
  const number = Number(text);
  if (!Number.isInteger(number) || number < min || number > max) throw badRequest(`${label} must be a whole number from ${min} to ${max}`);
  return number;
};

// One of a fixed list. The comparison is exact, so "Year" is not "year".
const choiceField = (value, label, allowed) => {
  if (typeof value !== 'string' || !allowed.includes(value)) throw badRequest(`${label} is not valid`);
  return value;
};

// An in-app path such as /billing. Query strings and other sites are refused.
const appPath = (value) => {
  if (typeof value !== 'string') return '';
  const path = value.trim();
  if (!/^\/[A-Za-z0-9/_-]{0,80}$/.test(path)) throw badRequest('That page address is not valid');
  return path;
};

module.exports = { badRequest, textField, idField, intField, choiceField, appPath, sendError };
