/**
 * Auth Routes
 * POST /api/auth/register  — User registration
 * POST /api/auth/verify-email — Verify registration email OTP
 * POST /api/auth/resend-verification-otp — Resend registration email OTP
 * POST /api/auth/login     — User login
 * POST /api/auth/logout    — User logout (blacklist token)
 * POST /api/auth/refresh   — Refresh token
 * POST /api/auth/forgot-password — Send password reset OTP
 * POST /api/auth/reset-password — Reset password with OTP
 * GET  /api/auth/personal_code — Generate short-lived 2FA code
 * PUT  /api/auth/password  — Change password
 */

const express = require("express");
const router = express.Router();

const authController = require("../controllers/auth.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authLimiter, authOtpLimiter } = require("../middlewares/rateLimit.middleware");

// POST /api/auth/register
router.post("/register", authOtpLimiter, authController.register);

// POST /api/auth/verify-email
router.post("/verify-email", authOtpLimiter, authController.verifyEmail);

// POST /api/auth/resend-verification-otp
router.post("/resend-verification-otp", authOtpLimiter, authController.resendVerificationOtp);

// POST /api/auth/login (with rate limiting)
router.post("/login", authLimiter, authController.login);

// POST /api/auth/forgot-password
router.post("/forgot-password", authOtpLimiter, authController.forgotPassword);

// POST /api/auth/reset-password
router.post("/reset-password", authOtpLimiter, authController.resetPassword);

// POST /api/auth/logout
router.post("/logout", authController.logout);

// POST /api/auth/refresh
router.post("/refresh", authController.refresh);

// GET /api/auth/personal_code (requires authentication)
router.get("/personal_code", authenticateToken, authController.generatePersonalCode);

// PUT /api/auth/password (requires authentication)
router.put("/password", authenticateToken, authController.changePassword);

module.exports = router;
