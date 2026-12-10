const express = require('express');
const { rateLimit } = require('express-rate-limit');
const prisma = require('../lib/prisma');
const { publicSite, publicSiteByDomain, publicBookingPage, publicBookingPageByDomain, publicShopPage, publicShopPageByDomain } = require('../controllers/sitesController');
const { createEnquiry, publicGallery } = require('../controllers/enquiryController');

const { recordVisit } = require('../lib/analytics');

const router = express.Router();

router.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many requests' },
}));

// Counts a page view only after the site is known to exist. A missing address writes nothing.
const trackSite = async (req, res, next) => {
  const slug = typeof req.params.slug === 'string' ? req.params.slug : '';
  const host = typeof req.params.host === 'string' ? req.params.host.toLowerCase() : '';
  const site = slug
    ? await prisma.site.findUnique({ where: { slug }, select: { id: true } })
    : host
      ? await prisma.site.findFirst({ where: { customDomain: host, customDomainVerifiedAt: { not: null } }, select: { id: true } })
      : null;
  if (site) recordVisit({ req, kind: 'site', site: slug || host, path: req.path });
  next();
};

router.get('/gallery', publicGallery);
router.get('/domain/:host/book', trackSite, publicBookingPageByDomain);
router.get('/domain/:host/shop', trackSite, publicShopPageByDomain);
router.get('/domain/:host', trackSite, publicSiteByDomain);
router.get('/:slug/book', trackSite, publicBookingPage);
router.get('/:slug/shop', trackSite, publicShopPage);
router.get('/:slug', trackSite, publicSite);
router.post('/:slug/enquiry', rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${req.params.slug}`,
  message: { error: 'Too many messages, try again later' },
}), express.urlencoded({ extended: false, limit: '20kb' }), createEnquiry);

module.exports = router;
