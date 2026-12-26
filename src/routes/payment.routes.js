const express = require("express");
const router = express.Router();

const paymentController = require("../controllers/payment.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const { paymentLimiter } = require("../middlewares/rateLimit.middleware");

const allowPaymentPurchaseUsers = authorizeRoles("user", "plus", "premium");
const allowPaymentViewers = authorizeRoles("user", "plus", "premium", "admin");

router.post(
  "/vnpay/create-url",
  paymentLimiter,
  authenticateToken,
  allowPaymentPurchaseUsers,
  paymentController.createVnpayPaymentUrl
);

router.get("/vnpay/return", paymentController.handleVnpayReturn);

router.get("/vnpay/ipn", paymentController.handleVnpayIpn);

router.get(
  "/:paymentId",
  authenticateToken,
  allowPaymentViewers,
  paymentController.getPaymentDetails
);

module.exports = router;
