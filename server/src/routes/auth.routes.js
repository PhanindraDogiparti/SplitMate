const express = require('express');
const { authenticateToken, createRateLimiter } = require('../middleware/auth');
const { validateBody } = require('../validators/schemas');
const {
  authRegisterSchema,
  authLoginSchema,
  authRequestOtpSchema,
  authVerifyOtpSchema,
  authResetPasswordSchema,
  profileUpdateSchema,
} = require('../validators/schemas');
const authController = require('../controllers/auth.controller');

const router = express.Router();

const authAttemptLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: 'Too many authentication attempts. Please try again in 15 minutes.',
});

const otpLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 6,
  message: 'Too many OTP requests. Please wait a few minutes before retrying.',
});

router.post('/register', authAttemptLimiter, validateBody(authRegisterSchema), authController.register);
router.post('/login', authAttemptLimiter, validateBody(authLoginSchema), authController.login);
router.post('/request-otp', otpLimiter, validateBody(authRequestOtpSchema), authController.requestOtp);
router.post('/verify-otp', authAttemptLimiter, validateBody(authVerifyOtpSchema), authController.verifyOtp);
router.post('/reset-password', authAttemptLimiter, validateBody(authResetPasswordSchema), authController.resetPassword);
router.patch('/profile', authenticateToken, validateBody(profileUpdateSchema), authController.saveProfile);

router.get('/me', authenticateToken, authController.me);
router.patch('/me', authenticateToken, validateBody(profileUpdateSchema), authController.updateProfile);
router.patch('/me/password', authenticateToken, authController.changePassword);

module.exports = router;