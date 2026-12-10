const express = require('express');
const cors = require('cors');
require('dotenv').config();

const jwtSecret = process.env.JWT_SECRET || '';
if (jwtSecret.length < 32 || /change-me/i.test(jwtSecret)) {
  console.error('JWT_SECRET must be at least 32 characters and must not contain "change-me"; refusing to start');
  process.exit(1);
}
if (!process.env.ANTHROPIC_API_KEY) {
  console.error('ANTHROPIC_API_KEY is not set; the builder and chat will fail until it is');
} else if (!process.env.ANTHROPIC_API_KEY.startsWith('sk-ant-')) {
  console.error('ANTHROPIC_API_KEY does not look like an Anthropic key');
}
const { modelLooksRight } = require('./lib/model');
if (!modelLooksRight) console.error('AI_MODEL or AI_MODEL_LIGHT does not look like a Claude model id');
if (process.env.NODE_ENV === 'production' && (!process.env.TURNSTILE_SITE_KEY || !process.env.TURNSTILE_SECRET_KEY)) {
  console.error('TURNSTILE_SITE_KEY and TURNSTILE_SECRET_KEY must both be set in production; public forms and challenged logins will be refused');
}
if (!process.env.ADMIN_USER_IDS) console.error('ADMIN_USER_IDS is not set; the analytics workbook stays closed');

const app = express();
const helmet = require('helmet');
app.disable('x-powered-by');
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// Middleware
app.set('trust proxy', 1);
const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:3000')
  .split(',')
  .map((o) => o.trim().replace(/\/$/, ''));
app.use(cors({ origin: allowedOrigins, credentials: true }));

// Webhook endpoint (must come before express.json())
const { handleWebhook } = require('./controllers/checkoutController');
app.post('/api/checkout/webhook', express.raw({ type: 'application/json' }), handleWebhook);

// Most routes take a small JSON body. Photos, chat files and site content are the exceptions.
const LARGE_JSON = ['/api/assistant', '/api/website', '/api/logo', '/api/sites', '/api/shop', '/api/projects'];
app.use((req, res, next) => {
  const large = LARGE_JSON.some((path) => req.path.startsWith(path));
  return express.json({ limit: large ? '12mb' : '100kb' })(req, res, (err) => {
    if (err) return next(err);
    if (req.body === null) return res.status(400).json({ error: 'The request body is not valid JSON' });
    return next();
  });
});

// Routes
const authRoutes = require('./routes/auth');
const chatRoutes = require('./routes/chat');
const checkoutRoutes = require('./routes/checkout');
const projectRoutes = require('./routes/projects');
const billingRoutes = require('./routes/billing');
const websiteRoutes = require('./routes/website');
const sitesRoutes = require('./routes/sites');
const publicSitesRoutes = require('./routes/publicSites');
const bookingRoutes = require('./routes/bookings');
const shopRoutes = require('./routes/shop');
const connectRoutes = require('./routes/connect');
const assistantRoutes = require('./routes/assistant');
const logoRoutes = require('./routes/logo');
app.use('/api/auth', authRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/checkout', checkoutRoutes);
app.use('/api/projects', projectRoutes);
app.use('/api/billing', billingRoutes);
app.use('/api/website', websiteRoutes);
app.use('/api/sites', sitesRoutes);
app.use('/api/public/sites', publicSitesRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/shop', shopRoutes);
app.use('/api/connect', connectRoutes);
app.use('/api/assistant', assistantRoutes);
app.use('/api/logo', logoRoutes);
app.use('/api/journey', require('./routes/journey'));
app.use('/api/mailboxes', require('./routes/mailboxes'));
app.use('/api/analytics', require('./routes/analytics'));
app.use('/api/enquiries', require('./routes/enquiries'));

// Health check
app.get('/api/health', (req, res) => {
  res.json({ status: 'Server is running' });
});

// Error handling
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'The request body is not valid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'The request is too large' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: 'Bad request' });
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong' });
});

app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const PORT = process.env.PORT || 3001;
const { ensureAccountColumns } = require('./lib/accountColumns');
ensureAccountColumns()
  .catch((error) => console.error('Could not prepare account columns:', error.message))
  .finally(() => {
    app.listen(PORT, () => {
      console.log(`✅ Server running on http://localhost:${PORT}`);
    });
  });