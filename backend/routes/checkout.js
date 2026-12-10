const express = require('express');
const { createCheckoutSession, createBadgeCheckout, getPlans, getOffers } = require('../controllers/checkoutController');
const auth = require('../middleware/auth');

const router = express.Router();

// Plan list is public pricing info
router.get('/plans', getPlans);
router.get('/offers', getOffers);
router.post('/create-session', auth, createCheckoutSession);
router.post('/badge', auth, createBadgeCheckout);

module.exports = router;
