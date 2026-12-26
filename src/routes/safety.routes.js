/**
 * Safety Routes
 * POST /api/safety/heartbeat - Gửi heartbeat signal
 * POST /api/safety/sos - Gửi tín hiệu cấp cứu
 * GET /api/safety/sos/:sosId - Kiểm tra trạng thái SOS
 * PUT /api/safety/sos/:sosId/cancel - Hủy SOS request
 */

const express = require("express");
const router = express.Router();

// Import middlewares
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const { heartbeatLimiter, recommendationLimiter } = require("../middlewares/rateLimit.middleware");

// Import controller
const {
  sendHeartbeat,
  sendSOS,
  getSOSStatus,
  cancelSOS
} = require("../controllers/safety.controller");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

/**
 * POST /api/safety/heartbeat
 * Gửi heartbeat signal định kỳ từ mobile app
 * 
 * Rate limit: 100 requests per 1 minute
 * Auth: Required (Bearer token)
 * 
 * Body: {
 *   lat: number,
 *   lng: number,
 *   isMoving: boolean,
 *   speed: number (km/h),
 *   accuracy: number (meters),
 *   clientRecordedAt: ISO date string (optional)
 * }
 * 
 * Flow:
 * 1. Rate Limiting - Giới hạn 100 req/1 min
 * 2. Authentication - Kiểm tra token
 * 3. Validation - Validate body params
 * 4. Controller - Xử lý heartbeat
 */
router.post(
  "/heartbeat",
  heartbeatLimiter,
  authenticateToken,
  allowAppUsers,
  sendHeartbeat
);

/**
 * POST /api/safety/sos
 * Gửi tín hiệu cấp cứu
 * 
 * Rate limit: Standard (20 requests per 15 minutes)
 * Auth: Required (Bearer token)
 * 
 * Body: {
 *   emergencyType: "accident"|"medical"|"safety",
 *   severity: 1-5,
 *   description: string,
 *   lat: number,
 *   lng: number,
 *   emergencyContacts: [ { name, phone } ]
 * }
 * 
 * Flow:
 * 1. Rate Limiting - Giới hạn requests
 * 2. Authentication - Kiểm tra token
 * 3. Controller - Xử lý SOS
 */
router.post(
  "/sos",
  recommendationLimiter,
  authenticateToken,
  allowAppUsers,
  sendSOS
);

/**
 * GET /api/safety/sos/:sosId
 * Kiểm tra trạng thái của một SOS request
 * 
 * Auth: Required (Bearer token)
 * 
 * Params: sosId (string)
 * 
 * Flow:
 * 1. Authentication - Kiểm tra token
 * 2. Controller - Lấy SOS status
 */
router.get(
  "/sos/:sosId",
  authenticateToken,
  allowAppUsers,
  getSOSStatus
);

/**
 * PUT /api/safety/sos/:sosId/cancel
 * Hủy SOS request
 * 
 * Auth: Required (Bearer token)
 * 
 * Params: sosId (string)
 * Body: {
 *   reason: string (optional)
 * }
 * 
 * Flow:
 * 1. Authentication - Kiểm tra token
 * 2. Controller - Hủy SOS
 */
router.put(
  "/sos/:sosId/cancel",
  authenticateToken,
  allowAppUsers,
  cancelSOS
);

module.exports = router;
