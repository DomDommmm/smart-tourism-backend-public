/**
 * User Routes
 * Endpoints for user operations
 */

const express = require("express");
const router = express.Router();
const userController = require("../controllers/user.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

/**
 * GET /api/users/profile
 * Get current user profile
 * Requires JWT token in Authorization header
 */
router.get("/profile", authenticateToken, allowAppUsers, userController.getProfile);
router.put("/profile", authenticateToken, allowAppUsers, userController.updateProfile);
router.put("/preferences", authenticateToken, allowAppUsers, userController.updatePreferences);
router.get("/favorites", authenticateToken, allowAppUsers, userController.listFavoritePlaces);
router.post("/favorites/:placeId", authenticateToken, allowAppUsers, userController.addFavoritePlace);
router.delete("/favorites/:placeId", authenticateToken, allowAppUsers, userController.removeFavoritePlace);

/**
 * GET /api/users/invoices
 * Get user's payment history
 * Requires JWT token
 */
router.get("/invoices", authenticateToken, allowAppUsers, userController.getInvoices);

router.get("/:userId/profile", userController.getPublicProfile);
router.get("/:userId/stats", userController.getPublicProfileStats);

module.exports = router;
