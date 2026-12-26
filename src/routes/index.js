const express = require("express");
const router = express.Router();

const authRoutes = require("./auth.routes");
const recommendationRoutes = require("./recommendation.routes");
const heartbeatRoutes = require("./heartbeat.routes");
const safetyRoutes = require("./safety.routes");
const adminRoutes = require("./admin.routes");
const jobsRoutes = require("./jobs.routes");
const userRoutes = require("./user.routes");
const weatherRoutes = require("./weather.routes");
const geocodeRoutes = require("./geocode.routes");
const groupRoutes = require("./group.routes");
const paymentRoutes = require("./payment.routes");
const notificationRoutes = require("./notification.routes");
const supportRoutes = require("./support.routes");
const communityRoutes = require("./community.routes");
const uploadRoutes = require("./upload.routes");

router.use("/auth", authRoutes);
router.use("/recommend", recommendationRoutes);
router.use("/heartbeat", heartbeatRoutes);
router.use("/safety", safetyRoutes);
router.use("/admin", adminRoutes);
router.use("/jobs", jobsRoutes);
router.use("/users", userRoutes);
router.use("/weather", weatherRoutes);
router.use("/geocode", geocodeRoutes);
router.use("/groups", groupRoutes);
router.use("/payments", paymentRoutes);
router.use("/notifications", notificationRoutes);
router.use("/support", supportRoutes);
router.use("/community", communityRoutes);
router.use("/upload", uploadRoutes);
router.use("/user", userRoutes);

module.exports = router;
