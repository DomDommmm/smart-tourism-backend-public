const mongoose = require("mongoose");

const Payment = require("../../models/payment.model");
const User = require("../../models/user.model");
const vnpayService = require("./vnpay.service");

const CREATE_PAYMENT_ALLOWED_FIELDS = new Set(["plan", "billingPeriod"]);
const REQUIRED_RETURN_FIELDS = [
  "vnp_TxnRef",
  "vnp_Amount",
  "vnp_ResponseCode",
  "vnp_SecureHash"
];
const PAYMENT_TRANSITIONS = {
  pending: new Set(["paid", "failed", "expired"])
};

const createError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};


const serializePayment = (payment) => {
  const plainPayment = typeof payment.toObject === "function" ? payment.toObject() : payment;

  return {
    id: plainPayment._id.toString(),
    invoiceNumber: plainPayment.invoiceNumber,
    user: plainPayment.user.toString(),
    provider: plainPayment.provider,
    plan: plainPayment.plan,
    billingPeriod: plainPayment.billingPeriod,
    amount: plainPayment.amount,
    currency: plainPayment.currency,
    txnRef: plainPayment.txnRef,
    status: plainPayment.status,
    fulfillmentStatus: plainPayment.fulfillmentStatus || "not_started",
    fulfilledAt: plainPayment.fulfilledAt || null,
    failureReason: plainPayment.failureReason || "",
    vnpResponseCode: plainPayment.vnpResponseCode,
    vnpTransactionStatus: plainPayment.vnpTransactionStatus,
    vnpTransactionNo: plainPayment.vnpTransactionNo,
    paidAt: plainPayment.paidAt,
    createdAt: plainPayment.createdAt,
    updatedAt: plainPayment.updatedAt
  };
};

const validateCreatePaymentInput = (body = {}) => {
  const errors = [];
  const fields = Object.keys(body || {});
  const unknownFields = fields.filter((field) => !CREATE_PAYMENT_ALLOWED_FIELDS.has(field));

  if (unknownFields.length > 0) {
    errors.push(`Unknown fields are not allowed: ${unknownFields.join(", ")}`);
  }

  const plan = typeof body.plan === "string" ? body.plan.trim().toLowerCase() : "";
  const hasBillingPeriod = Object.prototype.hasOwnProperty.call(body, "billingPeriod");
  const billingPeriod = hasBillingPeriod
    ? (typeof body.billingPeriod === "string" ? body.billingPeriod.trim().toLowerCase() : "")
    : "monthly";
  const planConfig = vnpayService.getPlanConfig(plan);

  if (!planConfig) {
    errors.push("plan must be one of plus, premium");
  }

  if (hasBillingPeriod && !["monthly", "annually"].includes(billingPeriod)) {
    errors.push("billingPeriod must be one of monthly, annually");
  }

  let finalAmount = 0;
  if (plan === "plus") {
    finalAmount = billingPeriod === "monthly" ? 20000 : 16000 * 12;
  } else if (plan === "premium") {
    finalAmount = billingPeriod === "monthly" ? 100000 : 80000 * 12;
  }

  return {
    isValid: errors.length === 0,
    errors,
    plan,
    billingPeriod,
    planConfig: planConfig ? { ...planConfig, amount: finalAmount } : null
  };
};

const assertPlanCanBePurchased = (currentRole, plan) => {
  if (currentRole === "admin") {
    throw createError(403, "Admin không được sử dụng luồng mua Plus hoặc Premium");
  }

  if (currentRole === "premium") {
    throw createError(409, "Tài khoản premium không thể mua thêm Plus hoặc Premium");
  }

  if (currentRole === "plus" && plan === "plus") {
    throw createError(409, "Tài khoản plus không thể mua lại gói Plus");
  }

  if (!["user", "plus"].includes(currentRole)) {
    throw createError(403, "Role không được phép sử dụng luồng thanh toán");
  }
};

const createVnpayPayment = async ({ user, body, req }) => {
  const validation = validateCreatePaymentInput(body);
  if (!validation.isValid) {
    throw createError(400, validation.errors.join("; "));
  }

  const currentRole = user.role || "user";
  assertPlanCanBePurchased(currentRole, validation.plan);
  vnpayService.assertConfigured();

  const payment = await Payment.create({
    user: user._id,
    plan: validation.plan,
    billingPeriod: validation.billingPeriod,
    amount: validation.planConfig.amount,
    txnRef: vnpayService.createTxnRef(),
    orderInfo: "Pending Order Info",
    status: "pending",
    fulfillmentStatus: "not_started"
  });

  payment.orderInfo = `Thong tin don hang Invoice ${payment.invoiceNumber}`;
  const paymentUrl = vnpayService.createPaymentUrl({ payment, req });
  payment.paymentUrl = paymentUrl;
  await payment.save();

  return {
    payment,
    paymentUrl
  };
};

const validateReturnPayload = (payload = {}) => {
  const errors = [];

  for (const field of REQUIRED_RETURN_FIELDS) {
    if (typeof payload[field] !== "string" || payload[field].trim() === "") {
      errors.push(`${field} is required`);
    }
  }

  if (payload.vnp_Amount !== undefined) {
    const amount = Number(payload.vnp_Amount);
    if (!Number.isInteger(amount) || amount <= 0) {
      errors.push("vnp_Amount must be a positive integer");
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

const buildGatewayFields = (payload, extraFields = {}) => ({
  rawReturnPayload: payload,
  vnpResponseCode: payload.vnp_ResponseCode || "",
  vnpTransactionStatus: payload.vnp_TransactionStatus || "",
  vnpTransactionNo: payload.vnp_TransactionNo || "",
  vnpBankCode: payload.vnp_BankCode || "",
  ...extraFields
});

const hasSecureHash = (payload = {}) => {
  return typeof payload.vnp_SecureHash === "string" && payload.vnp_SecureHash.trim() !== "";
};

const isAllowedPaymentTransition = (fromStatus, toStatus) => {
  return fromStatus === toStatus || Boolean(PAYMENT_TRANSITIONS[fromStatus]?.has(toStatus));
};

const buildCallbackResult = ({
  outcome,
  processed = false,
  paymentSuccess = false,
  payment = null,
  txnRef,
  responseCode,
  alreadyFinalized = false
}) => ({
  outcome,
  processed,
  paymentSuccess,
  payment,
  txnRef,
  responseCode,
  alreadyFinalized
});

const getTerminalCallbackResult = (payment, responseCode) => {
  const isPaid = payment.status === "paid";

  return buildCallbackResult({
    outcome: "PAYMENT_ALREADY_FINALIZED",
    processed: true,
    paymentSuccess: isPaid,
    payment,
    txnRef: payment.txnRef,
    responseCode: isPaid
      ? responseCode
      : payment.failureReason || responseCode || payment.vnpResponseCode || "PAYMENT_ALREADY_FINALIZED",
    alreadyFinalized: true
  });
};

const toReturnResult = (callbackResult) => {
  const returnResult = {
    success: callbackResult.paymentSuccess,
    txnRef: callbackResult.txnRef,
    responseCode: callbackResult.responseCode
  };

  if (callbackResult.payment) {
    returnResult.payment = callbackResult.payment;
  }

  return returnResult;
};

const toVnpayIpnResponse = (callbackResult) => {
  if (callbackResult.alreadyFinalized) {
    return {
      RspCode: "02",
      Message: "Order already confirmed"
    };
  }

  switch (callbackResult.outcome) {
    case "PAYMENT_PAID":
    case "PAYMENT_FAILED":
      return {
        RspCode: "00",
        Message: "Confirm Success"
      };
    case "PAYMENT_NOT_FOUND":
      return {
        RspCode: "01",
        Message: "Order not found"
      };
    case "AMOUNT_MISMATCH":
      return {
        RspCode: "04",
        Message: "Invalid amount"
      };
    case "INVALID_HASH":
      return {
        RspCode: "97",
        Message: "Invalid signature"
      };
    default:
      return {
        RspCode: "99",
        Message: "Unknown error"
      };
  }
};

const getFulfillmentUpdate = (user, plan, billingPeriod) => {
  if (!user || user.isActive === false) {
    throw createError(409, "Không thể cập nhật gói vì tài khoản không tồn tại hoặc đã bị khóa");
  }

  if (user.role === "admin") {
    throw createError(409, "Không thể fulfillment payment cho tài khoản admin");
  }

  const expiresAt = new Date();
  if (billingPeriod === "monthly") {
    expiresAt.setDate(expiresAt.getDate() + 30);
  } else {
    expiresAt.setDate(expiresAt.getDate() + 365);
  }

  if (plan === "plus") {
    if (user.role === "premium") {
      return {
        role: user.role,
        fulfillmentStatus: "skipped",
        failureReason: "USER_ALREADY_PREMIUM",
        expiresAt: user.subscriptionExpiresAt
      };
    }

    return {
      role: "plus",
      fulfillmentStatus: "applied",
      failureReason: "",
      expiresAt
    };
  }

  return {
    role: "premium",
    fulfillmentStatus: user.role === "premium" ? "skipped" : "applied",
    failureReason: user.role === "premium" ? "USER_ALREADY_PREMIUM" : "",
    expiresAt: user.role === "premium" ? user.subscriptionExpiresAt : expiresAt
  };
};

const markPaymentFailedIfPending = async ({ payment, payload, failureReason }) => {
  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: "pending" },
    {
      $set: buildGatewayFields(payload, {
        status: "failed",
        fulfillmentStatus: "skipped",
        failureReason
      })
    },
    { new: true, runValidators: true }
  );

  return {
    payment: updatedPayment || await Payment.findById(payment._id),
    updated: Boolean(updatedPayment)
  };
};

const expirePendingPayment = async ({ paymentId, failureReason = "PAYMENT_EXPIRED" }) => {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw createError(400, "paymentId format không hợp lệ");
  }

  const payment = await Payment.findById(paymentId);
  if (!payment) {
    throw createError(404, "Payment không tồn tại");
  }

  if (!isAllowedPaymentTransition(payment.status, "expired")) {
    return payment;
  }

  const updatedPayment = await Payment.findOneAndUpdate(
    { _id: payment._id, status: "pending" },
    {
      $set: {
        status: "expired",
        fulfillmentStatus: "skipped",
        failureReason
      }
    },
    { new: true, runValidators: true }
  );

  return updatedPayment || Payment.findById(payment._id);
};

const markPaymentPaidAndFulfill = async ({ payment, payload }) => {
  const session = await mongoose.startSession();

  try {
    let updatedPayment = null;

    await session.withTransaction(async () => {
      const currentPayment = await Payment.findOne({
        _id: payment._id,
        status: "pending"
      }).session(session);

      if (!currentPayment) {
        return;
      }

      const user = await User.findById(currentPayment.user).session(session);
      const fulfillmentUpdate = getFulfillmentUpdate(user, currentPayment.plan, currentPayment.billingPeriod);

      if (user.role !== fulfillmentUpdate.role || user.subscriptionExpiresAt !== fulfillmentUpdate.expiresAt) {
        user.role = fulfillmentUpdate.role;
        user.subscriptionExpiresAt = fulfillmentUpdate.expiresAt;
        await user.save({ session });
      }

      currentPayment.set(buildGatewayFields(payload, {
        status: "paid",
        paidAt: new Date(),
        fulfillmentStatus: fulfillmentUpdate.fulfillmentStatus,
        fulfilledAt: new Date(),
        failureReason: fulfillmentUpdate.failureReason
      }));
      await currentPayment.save({ session });
      updatedPayment = currentPayment;
    });

    return {
      payment: updatedPayment || await Payment.findById(payment._id),
      updated: Boolean(updatedPayment)
    };
  } finally {
    await session.endSession();
  }
};

const processVnpayCallback = async (payload = {}) => {
  const txnRef = payload.vnp_TxnRef;
  const responseCode = payload.vnp_ResponseCode;

  if (!hasSecureHash(payload) || !vnpayService.verifyReturnPayload(payload)) {
    return buildCallbackResult({
      outcome: "INVALID_HASH",
      txnRef,
      responseCode: "INVALID_HASH"
    });
  }

  const payloadValidation = validateReturnPayload(payload);

  if (!payloadValidation.isValid) {
    return buildCallbackResult({
      outcome: "MALFORMED_PAYLOAD",
      txnRef,
      responseCode: "MALFORMED_PAYLOAD"
    });
  }

  const payment = await Payment.findOne({ txnRef });
  if (!payment) {
    return buildCallbackResult({
      outcome: "PAYMENT_NOT_FOUND",
      txnRef,
      responseCode: "PAYMENT_NOT_FOUND"
    });
  }

  if (payment.status !== "pending") {
    return getTerminalCallbackResult(payment, responseCode);
  }

  const returnedAmount = Number(payload.vnp_Amount) / 100;
  const amountMatches = Number.isFinite(returnedAmount) && returnedAmount === payment.amount;
  const isGatewaySuccess = vnpayService.isSuccessfulPayment(payload);

  if (!amountMatches) {
    const { payment: failedPayment, updated } = await markPaymentFailedIfPending({
      payment,
      payload,
      failureReason: "AMOUNT_MISMATCH"
    });

    if (!updated) {
      return getTerminalCallbackResult(failedPayment, responseCode);
    }

    return buildCallbackResult({
      outcome: "AMOUNT_MISMATCH",
      processed: true,
      payment: failedPayment,
      txnRef: payment.txnRef,
      responseCode: "AMOUNT_MISMATCH"
    });
  }

  if (!isGatewaySuccess) {
    const { payment: failedPayment, updated } = await markPaymentFailedIfPending({
      payment,
      payload,
      failureReason: responseCode || "PAYMENT_FAILED"
    });

    if (!updated) {
      return getTerminalCallbackResult(failedPayment, responseCode);
    }

    return buildCallbackResult({
      outcome: "PAYMENT_FAILED",
      processed: true,
      payment: failedPayment,
      txnRef: payment.txnRef,
      responseCode: responseCode || "PAYMENT_FAILED"
    });
  }

  const { payment: paidPayment, updated } = await markPaymentPaidAndFulfill({ payment, payload });

  if (!updated) {
    return getTerminalCallbackResult(paidPayment, responseCode);
  }

  return buildCallbackResult({
    outcome: "PAYMENT_PAID",
    processed: true,
    paymentSuccess: paidPayment.status === "paid",
    payment: paidPayment,
    txnRef: payment.txnRef,
    responseCode
  });
};

const processVnpayReturn = async (payload = {}) => {
  const callbackResult = await processVnpayCallback(payload);
  return toReturnResult(callbackResult);
};

const getPaymentForViewer = async ({ paymentId, viewer }) => {
  if (!mongoose.isValidObjectId(paymentId)) {
    throw createError(400, "paymentId format không hợp lệ");
  }

  const payment = await Payment.findById(paymentId).lean();
  if (!payment) {
    throw createError(404, "Payment không tồn tại");
  }

  const isOwner = payment.user.toString() === viewer._id.toString();
  const isAdmin = viewer.role === "admin";
  if (!isOwner && !isAdmin) {
    throw createError(403, "Bạn không có quyền truy cập giao dịch này");
  }

  return serializePayment(payment);
};

module.exports = {
  createVnpayPayment,
  processVnpayCallback,
  processVnpayReturn,
  toVnpayIpnResponse,
  getPaymentForViewer,
  serializePayment,
  validateCreatePaymentInput,
  validateReturnPayload,
  assertPlanCanBePurchased,
  isAllowedPaymentTransition,
  expirePendingPayment
};
