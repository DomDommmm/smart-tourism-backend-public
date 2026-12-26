const express = require("express");
const router = express.Router();

const notificationController = require("../controllers/notification.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

router.get(
  "/",
  authenticateToken,
  allowAppUsers,
  notificationController.getNotifications
);

router.post(
  "/test",
  authenticateToken,
  allowAppUsers,
  notificationController.createTestNotification
);

router.put(
  "/read-all",
  authenticateToken,
  allowAppUsers,
  notificationController.markAllNotificationsRead
);

router.delete(
  "/",
  authenticateToken,
  allowAppUsers,
  notificationController.deleteAllNotifications
);

router.put(
  "/:id/read",
  authenticateToken,
  allowAppUsers,
  notificationController.markNotificationRead
);

module.exports = router;
