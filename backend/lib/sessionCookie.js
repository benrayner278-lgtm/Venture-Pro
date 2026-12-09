// The login session is an HttpOnly cookie on the website's own address.
// The browser never sees the token, so a script on the page cannot read it.
const COOKIE = 'vp_session';
const WEEK = 7 * 24 * 60 * 60;

const flags = (req) => {
  const secure = Boolean(req.secure || req.headers['x-forwarded-proto'] === 'https');
  return ['HttpOnly', 'Path=/', 'SameSite=Lax', secure ? 'Secure' : ''].filter(Boolean).join('; ');
};

const setSessionCookie = (res, req, token) => {
  res.append('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Max-Age=${WEEK}; ${flags(req)}`);
};

const clearSessionCookie = (res, req) => {
  res.append('Set-Cookie', `${COOKIE}=; Max-Age=0; ${flags(req)}`);
};

const readSessionCookie = (req) => {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return decodeURIComponent(rest.join('='));
  }
  return '';
};

// Cookie-authenticated changes must come from the website. A request from another site is refused.
const cookieOriginAllowed = (req) => {
  const allowed = (process.env.FRONTEND_URL || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean);
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin.replace(/\/$/, '') : '';
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : '';
  return allowed.some((item) => origin === item || referer === item || referer.startsWith(`${item}/`));
};

module.exports = { setSessionCookie, clearSessionCookie, readSessionCookie, cookieOriginAllowed };
