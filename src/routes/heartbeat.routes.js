/**
 * Heartbeat Routes
 * Endpoints for heartbeat statistics and history tracking
 */

const express = require("express");
const router = express.Router();
const heartbeatController = require("../controllers/heartbeat.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

/**
 * GET /api/heartbeat/stats
 * Get heartbeat statistics for current user
 * Requires: Authorization header with valid JWT token
 *
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "user": { "id": "665f..." },
 *     "totalHeartbeats": 120,
 *     "lastHeartbeat": { ... },
 *     "stats": {
 *       "averageSpeed": 25.5,
 *       "maxSpeed": 85,
 *       "minSpeed": 0,
 *       "movingTime": 80,
 *       "stationaryTime": 40,
 *       "movingPercentage": "66.67%"
 *     }
 *   }
 * }
 */
router.get(
  "/stats",
  authenticateToken,
  allowAppUsers,
  heartbeatController.getHeartbeatStats
);

/**
 * GET /api/heartbeat/history
 * Get heartbeat history for current user with pagination
 * Requires: Authorization header with valid JWT token
 *
 * Query Parameters:
 * - limit: number of records to return (default 50, max 100)
 * - offset: number of records to skip from end (default 0)
 *
 * Response (200):
 * {
 *   "success": true,
 *   "data": {
 *     "user": { "id": "665f..." },
 *     "pagination": {
 *       "limit": 50,
 *       "offset": 0,
 *       "totalRecords": 120
 *     },
 *     "history": [ ... ]
 *   }
 * }
 */
router.get(
  "/history",
  authenticateToken,
  allowAppUsers,
  heartbeatController.getHeartbeatHistory
);

/**
 * POST /api/heartbeat/clear
 * Clear all heartbeat history for current user
 * Requires: Authorization header with valid JWT token
 *
 * Response (200):
 * {
 *   "success": true,
 *   "message": "Heartbeat history cleared",
 *   "data": {
 *     "user": { "id": "665f..." },
 *     "deletedRecords": 120
 *   }
 * }
 */
router.post(
  "/clear",
  authenticateToken,
  allowAppUsers,
  heartbeatController.clearHeartbeatHistory
);

module.exports = router;
