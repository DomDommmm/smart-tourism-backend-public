const crypto = require("crypto");
const qs = require("qs");

const PLANS = {
  plus: {
    role: "plus",
    amount: 20000,
    label: "Plus"
  },
  premium: {
    role: "premium",
    amount: 100000,
    label: "Premium"
  }
};

const DEFAULT_PAYMENT_URL = "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html";
const DEFAULT_VERSION = "2.1.0";
const DEFAULT_COMMAND = "pay";
const DEFAULT_CURRENCY = "VND";
const DEFAULT_LOCALE = "vn";
const DEFAULT_ORDER_TYPE = "other";

const getRequiredEnv = (name) => {
  const value = process.env[name];
  if (!value) {
    const error = new Error(`${name} is not configured`);
    error.status = 500;
    throw error;
  }
  return value;
};

const pad = (value) => value.toString().padStart(2, "0");

const formatVnpDate = (date = new Date()) => {
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds())
  ].join("");
};

const getClientIp = (req) => {
  const forwardedFor = req.headers["x-forwarded-for"];
  if (typeof forwardedFor === "string" && forwardedFor.trim()) {
    return forwardedFor.split(",")[0].trim();
  }

  return req.ip || req.socket?.remoteAddress || "127.0.0.1";
};

const sortParams = (params) => {
  const sorted = {};
  const str = [];
  
  for (const key in params) {
    if (Object.prototype.hasOwnProperty.call(params, key)) {
      str.push(encodeURIComponent(key));
    }
  }
  
  str.sort();
  
  for (let i = 0; i < str.length; i++) {
    sorted[str[i]] = encodeURIComponent(String(params[str[i]])).replace(/%20/g, "+");
  }

  return sorted;
};

const stringifyParams = (params) => {
  return qs.stringify(params, { encode: false });
};

const createSecureHash = (params, hashSecret = getRequiredEnv("VNPAY_HASH_SECRET")) => {
  const sortedParams = sortParams(params);
  const signData = stringifyParams(sortedParams);

  return crypto
    .createHmac("sha512", hashSecret)
    .update(Buffer.from(signData, "utf-8"))
    .digest("hex");
};

const createTxnRef = () => {
  return `PAY${Date.now()}${crypto.randomInt(100000, 1000000)}`;
};

const getPlanConfig = (plan) => {
  const normalizedPlan = typeof plan === "string" ? plan.trim().toLowerCase() : "";
  return PLANS[normalizedPlan] ? { key: normalizedPlan, ...PLANS[normalizedPlan] } : null;
};

const assertConfigured = () => {
  getRequiredEnv("VNPAY_RETURN_URL");
  getRequiredEnv("VNPAY_TMN_CODE");
  getRequiredEnv("VNPAY_HASH_SECRET");
};

const createPaymentUrl = ({ payment, req }) => {
  const paymentUrl = process.env.VNPAY_PAYMENT_URL || DEFAULT_PAYMENT_URL;
  const returnUrl = getRequiredEnv("VNPAY_RETURN_URL");
  const tmnCode = getRequiredEnv("VNPAY_TMN_CODE");

  const vnpParams = {
    vnp_Version: process.env.VNPAY_VERSION || DEFAULT_VERSION,
    vnp_Command: process.env.VNPAY_COMMAND || DEFAULT_COMMAND,
    vnp_TmnCode: tmnCode,
    vnp_Amount: payment.amount * 100,
    vnp_CurrCode: DEFAULT_CURRENCY,
    vnp_TxnRef: payment.txnRef,
    vnp_OrderInfo: payment.orderInfo,
    vnp_OrderType: process.env.VNPAY_ORDER_TYPE || DEFAULT_ORDER_TYPE,
    vnp_Locale: process.env.VNPAY_LOCALE || DEFAULT_LOCALE,
    vnp_ReturnUrl: returnUrl,
    vnp_IpAddr: getClientIp(req),
    vnp_CreateDate: formatVnpDate()
  };

  const sortedParams = sortParams(vnpParams);
  sortedParams.vnp_SecureHash = createSecureHash(vnpParams);

  return `${paymentUrl}?${stringifyParams(sortedParams)}`;
};

const verifyReturnPayload = (payload = {}) => {
  const secureHash = payload.vnp_SecureHash;
  if (!secureHash || typeof secureHash !== "string") {
    return false;
  }

  const paramsToVerify = { ...payload };
  delete paramsToVerify.vnp_SecureHash;
  delete paramsToVerify.vnp_SecureHashType;

  const expectedHash = createSecureHash(paramsToVerify);
  const received = Buffer.from(secureHash.toLowerCase(), "hex");
  const expected = Buffer.from(expectedHash.toLowerCase(), "hex");

  const isValid = received.length === expected.length && crypto.timingSafeEqual(received, expected);

  if (!isValid) {
    console.log("=== VNPAY HASH MISMATCH ===");
    console.log("Payload:", payload);
    console.log("Expected Hash:", expectedHash);
    console.log("Received Hash:", secureHash);
    console.log("===========================");
  }

  return isValid;
};

const isSuccessfulPayment = (payload = {}) => {
  return payload.vnp_ResponseCode === "00" && payload.vnp_TransactionStatus === "00";
};

const getFrontendRedirectUrl = ({ success, paymentId, txnRef, responseCode }) => {
  const frontendBaseUrl = process.env.FRONTEND_BASE_URL || "http://localhost:5173";
  const fallbackBaseUrl = success
    ? "/payment/success"
    : "/payment/fail";
  const baseUrl = success
    ? process.env.FRONTEND_PAYMENT_SUCCESS_URL || fallbackBaseUrl
    : process.env.FRONTEND_PAYMENT_FAIL_URL || fallbackBaseUrl;

  const url = new URL(baseUrl, frontendBaseUrl);
  if (paymentId) url.searchParams.set("paymentId", paymentId);
  if (txnRef) url.searchParams.set("txnRef", txnRef);
  if (responseCode) url.searchParams.set("responseCode", responseCode);

  return url.toString();
};

module.exports = {
  PLANS,
  createTxnRef,
  getPlanConfig,
  assertConfigured,
  createPaymentUrl,
  verifyReturnPayload,
  isSuccessfulPayment,
  getFrontendRedirectUrl
};
