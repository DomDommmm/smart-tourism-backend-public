/**
 * Rate Limit Middleware
 * Giới hạn số lượng requests từ một IP trong một khoảng thời gian
 */

const rateLimit = require("express-rate-limit");

/**
 * Rate limiter cho Recommendation API
 * Max 20 requests per 15 minutes per IP
 */
const recommendationLimiter = rateLimit({
  windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.RATE_LIMIT_MAX_REQUESTS) || 1000, // Raised default limit to 1000 for smooth dev/debugging
  message: {
    success: false,
    message: "Too many recommendation requests, please try again later"
  },
  standardHeaders: true, // Return rate limit info in the `RateLimit-*` headers
  legacyHeaders: false // Disable the `X-RateLimit-*` headers
});

const intentAnalysisLimiter = rateLimit({
  windowMs: Number(process.env.INTENT_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.INTENT_RATE_LIMIT_MAX_REQUESTS) || 20,
  message: {
    success: false,
    message: "Too many intent analysis requests, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Rate limiter cho Auth API
 * Max 5 login attempts per 15 minutes
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: "Too many login attempts, please try again later"
  },
  skipSuccessfulRequests: true // Don't count successful requests
});

const authOtpLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: "Too many OTP requests, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

/**
 * Rate limiter cho Heartbeat API
 * Max 100 requests per minute (health check có thể gọi thường xuyên)
 */
const heartbeatLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: {
    success: false,
    message: "Too many heartbeat requests"
  }
});

const groupLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: {
    success: false,
    message: "Too many group requests, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

const groupCodeResetLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: {
    success: false,
    message: "Too many invite code reset requests, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

const paymentLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: {
    success: false,
    message: "Too many payment requests, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

const supportLimiter = rateLimit({
  windowMs: Number(process.env.SUPPORT_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  max: Number(process.env.SUPPORT_RATE_LIMIT_MAX_REQUESTS) || 30,
  message: {
    success: false,
    message: "Too many support messages, please try again later"
  },
  standardHeaders: true,
  legacyHeaders: false
});

module.exports = {
  recommendationLimiter,
  intentAnalysisLimiter,
  authLimiter,
  authOtpLimiter,
  heartbeatLimiter,
  groupLimiter,
  groupCodeResetLimiter,
  paymentLimiter,
  supportLimiter
};
