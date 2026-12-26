/**
 * Recommendation Routes
 * GET  /api/recommend/places         — Get recommendations with scoring
 * GET  /api/recommend/places/:placeId — Get place details with breakdown
 * POST /api/recommend/feedback        — Save user feedback
 */

const express = require("express");
const router = express.Router();

const recommendationController = require("../controllers/recommendation.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const weatherContextMiddleware = require("../middlewares/weatherContext.middleware");
const {
  recommendationLimiter,
  intentAnalysisLimiter
} = require("../middlewares/rateLimit.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

router.post(
  "/analyze-intent",
  intentAnalysisLimiter,
  authenticateToken,
  allowAppUsers,
  recommendationController.analyzeIntent
);

/**
 * GET /api/recommend/places
 * Query params: lat, lng, radius, limit, intent, type, and aspect sliders.
 * Middleware: rateLimit → auth → authorization → weather context → controller
 */
router.get(
  "/places",
  recommendationLimiter,
  authenticateToken,
  allowAppUsers,
  weatherContextMiddleware,
  recommendationController.getRecommendations
);

/**
 * GET /api/recommend/places/:placeId
 * Get detailed place information with scoring breakdown
 * Middleware: auth → authorization → controller
 */
router.get(
  "/places/:placeId",
  authenticateToken,
  allowAppUsers,
  recommendationController.getPlaceDetails
);

/**
 * POST /api/recommend/feedback
 * Save feedback for place (rating, clicked, etc.)
 * Middleware: auth → authorization → controller
 * Note: Auth required to prevent spam and track user feedback
 */
router.post(
  "/feedback",
  authenticateToken,
  allowAppUsers,
  recommendationController.saveFeedback
);

/**
 * POST /api/recommend/places/:placeId/reviews
 * Add user review (rating, comment) to a place
 * Middleware: auth -> authorization -> controller
 */
router.post(
  "/places/:placeId/reviews",
  authenticateToken,
  allowAppUsers,
  recommendationController.addPlaceReview
);

module.exports = router;
