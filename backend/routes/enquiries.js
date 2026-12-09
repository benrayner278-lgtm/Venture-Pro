const express = require('express');
const auth = require('../middleware/auth');
const { listEnquiries } = require('../controllers/enquiryController');

const router = express.Router();

router.use(auth);
router.get('/', listEnquiries);

module.exports = router;
