const jwt = require('jsonwebtoken');
const prisma = require('../lib/prisma');
const { readSessionCookie, cookieOriginAllowed } = require('../lib/sessionCookie');

// Verifies the session cookie, or "Authorization: Bearer <jwt>", and sets req.userId.
const authMiddleware = async (req, res, next) => {
  const header = req.headers.authorization || '';
  const [scheme, bearer] = header.split(' ');
  const viaCookie = !(scheme === 'Bearer' && bearer);
  const token = viaCookie ? readSessionCookie(req) : bearer;

  if (!token) {
    return res.status(401).json({ error: 'No token provided' });
  }
  if (viaCookie && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) && !cookieOriginAllowed(req)) {
    return res.status(401).json({ error: 'Invalid token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded || !decoded.userId) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    const user = await prisma.user.findUnique({ where: { id: decoded.userId }, select: { tokenVersion: true } });
    if (!user || (user.tokenVersion || 0) !== (decoded.tokenVersion || 0)) {
      return res.status(401).json({ error: 'Invalid token' });
    }
    req.userId = decoded.userId;
    next();
  } catch (error) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

// For legacy routes with a :userId param: reject if it is not the caller
const requireSelf = (req, res, next) => {
  if (req.params.userId && req.params.userId !== req.userId) {
    return res.status(403).json({ error: 'Forbidden' });
  }
  next();
};

module.exports = authMiddleware;
module.exports.requireSelf = requireSelf;
