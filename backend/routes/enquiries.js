const express = require('express');
const auth = require('../middleware/auth');
const { listEnquiries, markEnquiryRead, deleteEnquiry } = require('../controllers/enquiryController');

const router = express.Router();

router.use(auth);
router.get('/', listEnquiries);
router.post('/:id/read', markEnquiryRead);
router.delete('/:id', deleteEnquiry);

module.exports = router;
