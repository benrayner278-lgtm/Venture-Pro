// Analytics: page views from the app, and the owner-only report workbook.
const prisma = require('../lib/prisma');
const { recordVisit, buildReport, buildWorkbook } = require('../lib/analytics');

// The owner's accounts are listed in ADMIN_USER_IDS (comma separated user ids).
const isAdmin = async (userId) => {
  const ids = (process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean);
  return ids.includes(userId);
};

const requireAdmin = async (req, res, next) => {
  try {
    if (!(await isAdmin(req.userId))) return res.status(403).json({ error: 'Not allowed' });
    next();
  } catch (error) {
    console.error('Admin check error:', error);
    res.status(500).json({ error: 'Could not check access' });
  }
};

// The app records a page view when a page is opened. Only app paths are accepted.
const trackAppVisit = async (req, res) => {
  let path = '/';
  try {
    const { appPath } = require('../lib/inputs');
    path = appPath(typeof req.body?.path === 'string' ? req.body.path : '/');
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  await recordVisit({ req, kind: 'app', path });
  res.status(204).end();
};

const reportWorkbook = async (req, res) => {
  try {
    const report = await buildReport();
    const buffer = await buildWorkbook(report);
    const day = report.generatedAt.toISOString().slice(0, 10);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="venture-pro-analytics-${day}.xlsx"`,
    });
    res.send(buffer);
  } catch (error) {
    console.error('Analytics report error:', error);
    res.status(500).json({ error: 'Could not build the report' });
  }
};

module.exports = { requireAdmin, isAdmin, trackAppVisit, reportWorkbook };
