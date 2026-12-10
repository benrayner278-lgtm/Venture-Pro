const express = require('express');
const { signup, login, logout, verifyEmail, resendVerification } = require('../controllers/authController');
const { getAccount, updateAccount, updateContact, changePassword, deleteAccount } = require('../controllers/accountController');
const { requestReset, resetPassword, validateReset } = require('../controllers/passwordResetController');
const { loginLimiter, signupLimiter, forgotLimiter, resetLimiter, passwordCheckLimiter } = require('../middleware/rateLimit');
const auth = require('../middleware/auth');
const { siteKey, secretKey } = require('../lib/turnstile');

const router = express.Router();

router.get('/captcha', (req, res) => {
  const key = siteKey();
  res.json({ siteKey: key && secretKey() ? key : null });
});
router.post('/signup', signupLimiter, signup);
router.post('/login', loginLimiter, login);
router.post('/logout', auth, logout);
router.post('/forgot', forgotLimiter, requestReset);
router.post('/reset', resetLimiter, resetPassword);
router.get('/reset/validate', resetLimiter, validateReset);
router.post('/verify', resetLimiter, verifyEmail);
router.post('/verify/resend', auth, forgotLimiter, resendVerification);
router.get('/me', auth, getAccount);
const limitPasswordCheck = (req, res, next) => {
  if (typeof req.body?.currentPassword === 'string' || typeof req.body?.password === 'string') return passwordCheckLimiter(req, res, next);
  return next();
};
router.patch('/me', auth, limitPasswordCheck, updateAccount);
router.put('/contact', auth, updateContact);
router.delete('/me', auth, deleteAccount);
router.post('/password', auth, resetLimiter, changePassword);

module.exports = router;
