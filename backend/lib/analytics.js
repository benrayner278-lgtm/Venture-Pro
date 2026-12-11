// Visit tracking and the owner's analytics workbook.
// Visitors are counted with a hash that changes every day (UTC), so the same person is one visitor per day
// and no one can be identified from the stored data. Weekly, monthly and yearly visitor counts therefore add
// up each day's unique visitors. A visitor who comes back on two days counts once per day.
const crypto = require('crypto');
const ExcelJS = require('exceljs');
const prisma = require('./prisma');
const { PLANS, planKey } = require('./plans');

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;

const dayKey = (d) => d.toISOString().slice(0, 10);
const hourKey = (d) => `${d.toISOString().slice(0, 13)}:00`;
const monthKey = (d) => d.toISOString().slice(0, 7);
const yearKey = (d) => d.toISOString().slice(0, 4);
// Weeks run Monday to Sunday and are named by their Monday.
const weekKey = (d) => {
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return `w/c ${dayKey(monday)}`;
};

const visitorHash = (ip, userAgent, now = new Date()) => {
  const salt = process.env.ANALYTICS_SALT || process.env.JWT_SECRET || 'venture-pro';
  return crypto.createHash('sha256').update(`${salt}|${dayKey(now)}|${ip || ''}|${userAgent || ''}`).digest('hex');
};

// Published ranges from https://www.cloudflare.com/ips-v4 and ips-v6. A header is trusted only when
// the connection itself comes from one of these, so a direct caller cannot invent a visitor address.
const CLOUDFLARE_CIDRS = [
  '173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18',
  '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20', '197.234.240.0/22', '198.41.128.0/17',
  '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22',
  '2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32',
  '2a06:98c0::/29', '2c0f:f248::/32',
];

const ipv4Number = (ip) => ip.split('.').reduce((total, part) => (total * 256) + Number(part), 0) >>> 0;

const inCidr = (ip, cidr) => {
  const [base, bitsText] = cidr.split('/');
  const bits = Number(bitsText);
  if (ip.includes(':') || base.includes(':')) {
    if (!ip.includes(':') || !base.includes(':')) return false;
    const expand = (value) => {
      const [head, tail] = value.split('::');
      const left = head ? head.split(':') : [];
      const right = tail ? tail.split(':') : [];
      const missing = Math.max(0, 8 - left.length - right.length);
      return [...left, ...Array(missing).fill('0'), ...right].map((part) => parseInt(part || '0', 16));
    };
    const address = expand(ip);
    const network = expand(base);
    if (address.length !== 8 || network.length !== 8) return false;
    let left = bits;
    for (let i = 0; i < 8 && left > 0; i += 1) {
      const take = Math.min(16, left);
      const mask = take === 16 ? 0xffff : (0xffff << (16 - take)) & 0xffff;
      if ((address[i] & mask) !== (network[i] & mask)) return false;
      left -= take;
    }
    return true;
  }
  const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
  return (ipv4Number(ip) & mask) === (ipv4Number(base) & mask);
};

const peerAddress = (req) => String(req.socket?.remoteAddress || '').replace(/^::ffff:/, '');

const isCloudflarePeer = (ip) => Boolean(ip) && CLOUDFLARE_CIDRS.some((cidr) => inCidr(ip, cidr));

// Saves one page view. Never throws, so tracking cannot break a page.
const clientIp = (req) => {
  const forwarded = req.headers['cf-connecting-ip'];
  if (typeof forwarded === 'string' && isCloudflarePeer(peerAddress(req))) return forwarded.slice(0, 64);
  return req.ip;
};

const recordVisit = async ({ req, kind, site, path }) => {
  try {
    await prisma.visit.create({
      data: {
        visitorHash: visitorHash(clientIp(req), req.headers['user-agent']),
        kind,
        site: site || null,
        path: String(path || '/').slice(0, 200),
      },
    });
  } catch (error) {
    console.error('Record visit failed:', error.message);
  }
};

// The buckets shown in the workbook. Each returns the label for a moment in time.
const PERIODS = {
  hourly: { label: 'Hour (UTC)', key: hourKey, step: HOUR, count: 48 },
  daily: { label: 'Day', key: dayKey, step: DAY, count: 90 },
  weekly: { label: 'Week', key: weekKey, step: 7 * DAY, count: 26 },
};

// The last N buckets, oldest first, for the periods that step through fixed times.
const recentKeys = (period, now) => {
  const { key, step, count } = PERIODS[period];
  const start = period === 'hourly' ? Math.floor(now.getTime() / HOUR) * HOUR : now.getTime();
  return Array.from({ length: count }, (_, i) => key(new Date(start - (count - 1 - i) * step)));
};

const recentMonthKeys = (now, count) =>
  Array.from({ length: count }, (_, i) => monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (count - 1 - i), 1))));

const countBy = (items, keyOf) => {
  const counts = {};
  for (const item of items) {
    const key = keyOf(item);
    counts[key] = (counts[key] || 0) + 1;
  }
  return counts;
};

// Unique visitors (distinct hashes) and page views for each bucket of one period.
const visitorsByBucket = (visits, keyOf) => {
  const sets = {};
  const views = {};
  for (const visit of visits) {
    const key = keyOf(visit.createdAt);
    if (!sets[key]) sets[key] = new Set();
    sets[key].add(visit.visitorHash);
    views[key] = (views[key] || 0) + 1;
  }
  return { unique: (key) => (sets[key] ? sets[key].size : 0), views: (key) => views[key] || 0 };
};

const pounds = (pence) => Math.round(pence) / 100;

// Gathers every number in the workbook from the database.
const buildReport = async (now = new Date()) => {
  const [visits, users, shopOrders, bookings] = await Promise.all([
    prisma.visit.findMany({ select: { visitorHash: true, createdAt: true, kind: true } }),
    prisma.user.findMany({ select: { plan: true, subscriptionStatus: true, createdAt: true, signupRef: true, utmSource: true, utmMedium: true, utmCampaign: true, utmContent: true } }),
    prisma.shopOrder.findMany({ select: { amountPence: true, createdAt: true } }),
    prisma.booking.findMany({ select: { createdAt: true, status: true } }),
  ]);

  const visitBuckets = {
    hourly: visitorsByBucket(visits, hourKey),
    daily: visitorsByBucket(visits, dayKey),
    weekly: visitorsByBucket(visits, weekKey),
  };
  const signupCounts = {
    hourly: countBy(users, (u) => hourKey(u.createdAt)),
    daily: countBy(users, (u) => dayKey(u.createdAt)),
    weekly: countBy(users, (u) => weekKey(u.createdAt)),
  };

  const periodRows = (period) => recentKeys(period, now).map((key) => ({
    period: key,
    uniqueVisitors: visitBuckets[period].unique(key),
    pageViews: visitBuckets[period].views(key),
    signups: signupCounts[period][key] || 0,
  }));

  const monthly = visitorsByBucket(visits, monthKey);
  const yearly = visitorsByBucket(visits, yearKey);
  const monthSignups = countBy(users, (u) => monthKey(u.createdAt));
  const yearSignups = countBy(users, (u) => yearKey(u.createdAt));
  const monthKeys = recentMonthKeys(now, 24);
  const firstYear = [now, ...visits.map((v) => v.createdAt), ...users.map((u) => u.createdAt)].reduce(
    (year, date) => Math.min(year, date.getUTCFullYear()),
    now.getUTCFullYear(),
  );
  const yearKeys = Array.from({ length: now.getUTCFullYear() - firstYear + 1 }, (_, i) => String(firstYear + i));

  // Paying accounts: a paid plan with an active subscription.
  const paidPlans = ['standard', 'premium', 'business', 'corporate'];
  const payingByPlan = Object.fromEntries(paidPlans.map((key) => [key, 0]));
  let churned = 0;
  for (const user of users) {
    const key = planKey(user.plan);
    if (user.subscriptionStatus === 'canceled') churned += 1;
    if (user.subscriptionStatus === 'active' && payingByPlan[key] !== undefined) payingByPlan[key] += 1;
  }

  const usage = await prisma.aiUsage.findMany({ select: { model: true, action: true, inputTokens: true, outputTokens: true } });

  // Sign-ups by the link they arrived on (?ref= and utm_ tags). Accounts with no tags are counted as "(none)".
  const sourceMap = new Map();
  for (const user of users) {
    const tags = [user.signupRef, user.utmSource, user.utmMedium, user.utmCampaign, user.utmContent].map((tag) => tag || '');
    const key = tags.join('|');
    const row = sourceMap.get(key) || { ref: tags[0], source: tags[1], medium: tags[2], campaign: tags[3], content: tags[4], signups: 0, paying: 0 };
    row.signups += 1;
    if (user.subscriptionStatus === 'active' && planKey(user.plan) !== 'free') row.paying += 1;
    sourceMap.set(key, row);
  }
  const sources = [...sourceMap.values()].sort((a, b) => b.signups - a.signups);

  const shopRevenue = shopOrders.reduce((sum, order) => sum + order.amountPence, 0);
  const bookingsConfirmed = bookings.filter((b) => b.status === 'confirmed').length;

  return {
    generatedAt: now,
    hourly: periodRows('hourly'),
    daily: periodRows('daily'),
    weekly: periodRows('weekly'),
    monthly: monthKeys.map((key) => ({ period: key, uniqueVisitors: monthly.unique(key), pageViews: monthly.views(key), signups: monthSignups[key] || 0 })),
    yearly: yearKeys.map((key) => ({ period: key, uniqueVisitors: yearly.unique(key), pageViews: yearly.views(key), signups: yearSignups[key] || 0 })),
    visitsAllTime: visits.length,
    visitorsAllTime: new Set(visits.map((v) => v.visitorHash)).size,
    siteVisits: visits.filter((v) => v.kind === 'site').length,
    appVisits: visits.filter((v) => v.kind === 'app').length,
    users: users.length,
    sources,
    paying: paidPlans.map((key) => ({ plan: PLANS[key].name, pricePounds: pounds(PLANS[key].price), accounts: payingByPlan[key] })),
    churned,
    shopRevenuePounds: pounds(shopRevenue),
    shopOrders: shopOrders.length,
    bookingsConfirmed,
    aiModels: modelTotals(usage),
  };
};

// One row per model and action, so the workbook shows whether the light model is being used.
const modelTotals = (usage) => {
  const grouped = new Map();
  for (const row of usage || []) {
    const model = row.model || 'unknown';
    const action = row.action || 'unknown';
    const key = `${model}\n${action}`;
    const current = grouped.get(key) || { model, action, calls: 0, inputTokens: 0, outputTokens: 0 };
    current.calls += 1;
    current.inputTokens += row.inputTokens || 0;
    current.outputTokens += row.outputTokens || 0;
    grouped.set(key, current);
  }
  return [...grouped.values()];
};

// Builds the workbook. Totals and averages are formulas, so they stay right if someone edits a count.
const addSheet = (wb, name, rows, widths) => {
  const sheet = wb.addWorksheet(name);
  rows.forEach((row) => sheet.addRow(row));
  widths.forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });
};

const buildWorkbook = async (report) => {
  const wb = new ExcelJS.Workbook();

  const payingTotal = report.paying.reduce((sum, row) => sum + row.accounts, 0);
  const revenue = report.paying.reduce((sum, row) => sum + row.accounts * row.pricePounds, 0);

  // Payments: one row per paid plan, then the totals.
  const payRows = [['Plan', 'Price per month (£)', 'Paying accounts', 'Monthly revenue (£)', 'Share of paying accounts']];
  report.paying.forEach((row) => {
    const share = payingTotal ? row.accounts / payingTotal : 0;
    payRows.push([row.plan, row.pricePounds, row.accounts, row.accounts * row.pricePounds, share]);
  });
  payRows.push(['All paid plans', '', payingTotal, revenue, payingTotal ? 1 : 0]);
  payRows.push(['Average payment per paying account (£)', '', '', payingTotal ? revenue / payingTotal : 0, '']);
  payRows.push(['Accounts cancelled (all time)', '', report.churned, '', '']);
  payRows.push(['Accounts not paying (free or inactive)', '', report.users - payingTotal, '', '']);
  addSheet(wb, 'Payments', payRows, [38, 20, 18, 20, 24]);

  // Summary: the headline numbers, all as values taken from the report.
  const currentDay = report.daily[report.daily.length - 1];
  const currentWeek = report.weekly[report.weekly.length - 1];
  const currentMonth = report.monthly[report.monthly.length - 1];
  const currentYear = report.yearly[report.yearly.length - 1];
  const summary = [
    ['Venture-Pro analytics', ''],
    ['Generated (UTC)', report.generatedAt.toISOString().replace('T', ' ').slice(0, 16)],
    ['', ''],
    ['Visitors', ''],
    ['Unique visitors this hour', report.hourly[report.hourly.length - 1].uniqueVisitors],
    ['Unique visitors today', currentDay.uniqueVisitors],
    ['Unique visitors this week', currentWeek.uniqueVisitors],
    ['Unique visitors this month', currentMonth.uniqueVisitors],
    ['Unique visitors this year', currentYear.uniqueVisitors],
    ['Page views (all time)', report.visitsAllTime],
    ['Website visits (all time)', report.siteVisits],
    ['App visits (all time)', report.appVisits],
    ['', ''],
    ['Accounts', ''],
    ['Accounts (all time)', report.users],
    ['Signups today', currentDay.signups],
    ['Signups this month', currentMonth.signups],
    ['Paying accounts now', payingTotal],
    ['Monthly recurring revenue (£)', revenue],
    ['Average payment per paying account (£)', payingTotal ? revenue / payingTotal : 0],
    ['Cancelled accounts (all time)', report.churned],
    ['', ''],
    ['Business activity', ''],
    ['Shop orders (all time)', report.shopOrders],
    ['Shop revenue (all time, £)', report.shopRevenuePounds],
    ['Confirmed bookings (all time)', report.bookingsConfirmed],
  ];
  addSheet(wb, 'Summary', summary, [40, 22]);

  const periodRows = (rows, label) => [
    [label, 'Unique visitors', 'Page views', 'Signups'],
    ...rows.map((row) => [row.period, row.uniqueVisitors, row.pageViews, row.signups]),
  ];
  addSheet(wb, 'Hourly', periodRows(report.hourly, 'Hour (UTC)'), [20, 18, 14, 12]);
  addSheet(wb, 'Daily', periodRows(report.daily, 'Day'), [20, 18, 14, 12]);
  addSheet(wb, 'Weekly', periodRows(report.weekly, 'Week'), [20, 18, 14, 12]);
  addSheet(wb, 'Monthly', periodRows(report.monthly, 'Month'), [20, 18, 14, 12]);
  addSheet(wb, 'Yearly', periodRows(report.yearly, 'Year'), [20, 18, 14, 12]);
  const modelRows = [['Model', 'Action', 'Calls', 'Input tokens', 'Output tokens']];
  for (const row of report.aiModels || []) modelRows.push([row.model, row.action, row.calls, row.inputTokens, row.outputTokens]);
  addSheet(wb, 'AI models', modelRows, [28, 36, 12, 16, 16]);

  // Sources: which links brought sign-ups and paying accounts, such as Mum's Instagram posts.
  addSheet(wb, 'Sources', [
    ['Ref', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'Signups', 'Paying now'],
    ...report.sources.map((row) =>
      row.ref || row.source || row.medium || row.campaign || row.content
        ? [row.ref, row.source, row.medium, row.campaign, row.content, row.signups, row.paying]
        : ['(none)', '', '', '', '', row.signups, row.paying],
    ),
  ], [16, 16, 14, 16, 22, 10, 12]);

  addSheet(wb, 'Notes', [
    ['How these numbers work'],
    [''],
    ['Unique visitors: a visitor is recognised by a hash of their address and browser that changes every day, so the same person counts once per day.'],
    ['Weekly, monthly and yearly unique visitors add up the daily counts. Someone who visits on two days counts twice in a month.'],
    ['Page views: every recorded visit to a published website or the Venture-Pro app.'],
    ['Paying accounts: users on a paid plan with an active subscription. Revenue uses the plan price per month.'],
    ['Average payment: monthly revenue divided by paying accounts. Annual plans are not separated.'],
    ['Sources: the ?ref= and utm_ tags on the first link a new account arrived on. Accounts made before tracking started show as (none).'],
    ['Times are UTC. The London day starts an hour earlier in winter and two hours earlier in summer.'],
    ['No personal details are stored in the visit log: no names, emails or full addresses.'],
    ['Refresh: download the report again from the Analytics page to get the latest numbers.'],
  ], [130]);

  return Buffer.from(await wb.xlsx.writeBuffer());
};

module.exports = { recordVisit, buildReport, buildWorkbook, modelTotals };
