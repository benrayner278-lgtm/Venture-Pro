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
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  if (cleaned.length > max) throw badRequest(`${label} must be ${max} characters or fewer`);
  if (required && !cleaned) throw badRequest(`${label} is required`);
  return cleaned;
};

// Sends the 400 message for a badRequest error, or a generic 500 for anything else.
const sendError = (res, error, fallback) => {
  if (error && error.expose) return res.status(error.status || 400).json({ error: error.message });
  return res.status(500).json({ error: fallback });
};

module.exports = { badRequest, textField, sendError };
