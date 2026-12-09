const express = require('express');
const authMiddleware = require('../middleware/auth');
const { getSite, checkSlug, previewSite, downloadSite, createSite, listSites, updateSite, deleteSite, setCustomDomain, checkCustomDomain, removeCustomDomain, setSiteLogo } = require('../controllers/sitesController');
const { setGallery } = require('../controllers/enquiryController');

const router = express.Router();

router.use(authMiddleware);

router.get('/check', checkSlug);
router.post('/preview', previewSite);
router.post('/download', downloadSite);
router.get('/', listSites);
router.get('/:siteId', getSite);
router.post('/', createSite);
router.put('/:siteId', updateSite);
router.put('/:siteId/logo', setSiteLogo);
router.put('/:siteId/gallery', setGallery);
router.delete('/:siteId', deleteSite);
router.put('/:siteId/domain', setCustomDomain);
router.post('/:siteId/domain/check', checkCustomDomain);
router.delete('/:siteId/domain', removeCustomDomain);

module.exports = router;
