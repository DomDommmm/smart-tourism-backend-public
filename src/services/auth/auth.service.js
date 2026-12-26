const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const User = require("../../models/user.model");
const RefreshToken = require("../../models/refreshToken.model");
const authHelper = require("../../helpers/auth.helper");
const tokenHelper = require("../../helpers/token.helper");
const emailService = require("../email/email.service");

const PASSWORD_SALT_ROUNDS = 10;
const OTP_EXPIRY_MINUTES = 5;
const OTP_EXPIRY_MS = OTP_EXPIRY_MINUTES * 60 * 1000;
const MAX_OTP_ATTEMPTS = 5;

const DEFAULT_PREFERENCES = {
  quiet: 0.5,
  wifi: 0.5,
  spacious: 0.5,
  service: 0.5,
  view: 0.5,
  food_quality: 0.5,
  ambiance: 0.5,
  notificationPreferences: {
    groupLocationUpdates: true,
    weatherSensitiveRecommendations: true,
    weeklyTripSummary: false
  },
  privacySettings: {
    useIntentText: true,
    sharePreciseLocation: true,
    keepGpsTimeline: true
  },
  tags: {}
};

const createError = (status, message) => Object.assign(new Error(message), { status });

const createOtp = () => crypto.randomInt(100000, 1000000).toString();

const hashOtp = (otp) => bcrypt.hash(otp, PASSWORD_SALT_ROUNDS);

const getRequestMeta = (req = {}) => ({
  createdByIp: req.ip || req.headers?.["x-forwarded-for"]?.split(",")[0]?.trim() || "",
  userAgent: req.headers?.["user-agent"] || ""
});

const issueTokenPair = async (user, req) => {
  const refreshToken = tokenHelper.generateRefreshToken();
  const tokenHash = tokenHelper.hashRefreshToken(refreshToken);
  const refreshTokenExpiresAt = tokenHelper.getRefreshTokenExpiresAt();
  const requestMeta = getRequestMeta(req);

  await RefreshToken.create({
    user: user._id,
    tokenHash,
    expiresAt: refreshTokenExpiresAt,
    ...requestMeta
  });

  const accessToken = tokenHelper.generateAccessToken(user._id.toString());

  return {
    accessToken,
    token: accessToken,
    expiresIn: tokenHelper.ACCESS_TOKEN_EXPIRY_SECONDS,
    refreshToken,
    refreshTokenExpiresAt,
    user: authHelper.sanitizeUser(user)
  };
};

const rotateRefreshToken = async (rawRefreshToken, req) => {
  if (!rawRefreshToken) {
    throw createError(401, "Refresh token không được cung cấp");
  }

  const now = new Date();
  const tokenHash = tokenHelper.hashRefreshToken(rawRefreshToken);
  const nextRefreshToken = tokenHelper.generateRefreshToken();
  const nextTokenHash = tokenHelper.hashRefreshToken(nextRefreshToken);
  const nextRefreshTokenExpiresAt = tokenHelper.getRefreshTokenExpiresAt();

  const oldRefreshToken = await RefreshToken.findOneAndUpdate(
    {
      tokenHash,
      revokedAt: null,
      expiresAt: { $gt: now }
    },
    {
      revokedAt: now,
      replacedByTokenHash: nextTokenHash
    },
    { new: false }
  );

  if (!oldRefreshToken) {
    throw createError(401, "Refresh token không hợp lệ hoặc đã hết hạn");
  }

  const user = await User.findById(oldRefreshToken.user);
  if (!user || user.isActive === false || user.isEmailVerified === false) {
    throw createError(401, "Tài khoản không hợp lệ hoặc chưa được xác minh");
  }

  const requestMeta = getRequestMeta(req);
  await RefreshToken.create({
    user: user._id,
    tokenHash: nextTokenHash,
    expiresAt: nextRefreshTokenExpiresAt,
    ...requestMeta
  });

  const accessToken = tokenHelper.generateAccessToken(user._id.toString());

  return {
    accessToken,
    token: accessToken,
    expiresIn: tokenHelper.ACCESS_TOKEN_EXPIRY_SECONDS,
    refreshToken: nextRefreshToken,
    refreshTokenExpiresAt: nextRefreshTokenExpiresAt,
    user: authHelper.sanitizeUser(user)
  };
};

const revokeRefreshToken = async (rawRefreshToken) => {
  if (!rawRefreshToken) return;

  await RefreshToken.updateOne(
    {
      tokenHash: tokenHelper.hashRefreshToken(rawRefreshToken),
      revokedAt: null
    },
    { revokedAt: new Date() }
  );
};

const revokeAllUserRefreshTokens = async (userId) => {
  if (!userId) return;

  await RefreshToken.updateMany(
    {
      user: userId,
      revokedAt: null
    },
    { revokedAt: new Date() }
  );
};

const safeSendEmailVerificationOtp = async (email, otp) => {
  try {
    await emailService.sendEmailVerificationOtp(email, otp, OTP_EXPIRY_MINUTES);
    return true;
  } catch (error) {
    console.error("Failed to send email verification OTP:", {
      email,
      message: error.message
    });
    return false;
  }
};

const safeSendPasswordResetOtp = async (email, otp) => {
  try {
    await emailService.sendPasswordResetOtp(email, otp, OTP_EXPIRY_MINUTES);
    return true;
  } catch (error) {
    console.error("Failed to send password reset OTP:", {
      email,
      message: error.message
    });
    return false;
  }
};

const assertOtpUsable = (hash, expiresAt, attempts, invalidMessage) => {
  if (!hash || !expiresAt || expiresAt.getTime() < Date.now()) {
    throw createError(400, "OTP đã hết hạn hoặc không hợp lệ");
  }

  if (attempts >= MAX_OTP_ATTEMPTS) {
    throw createError(429, invalidMessage);
  }
};

const registerUser = async ({ name, email, password }) => {
  const existingUser = await User.findOne({ email }).lean();

  if (existingUser) {
    throw createError(409, "Email đã được sử dụng");
  }

  const otp = createOtp();
  const [passwordHash, emailVerificationOtpHash] = await Promise.all([
    bcrypt.hash(password, PASSWORD_SALT_ROUNDS),
    hashOtp(otp)
  ]);

  const newUser = await User.create({
    name: name.trim(),
    email,
    passwordHash,
    isEmailVerified: false,
    emailVerificationOtpHash,
    emailVerificationOtpExpiresAt: new Date(Date.now() + OTP_EXPIRY_MS),
    emailVerificationOtpAttempts: 0,
    preferences: DEFAULT_PREFERENCES
  });

  const emailSent = await safeSendEmailVerificationOtp(email, otp);

  return {
    user: authHelper.sanitizeUser(newUser),
    emailSent
  };
};

const resendEmailVerificationOtp = async (email) => {
  const user = await User.findOne({ email }).select("+emailVerificationOtpHash");

  if (!user || user.isActive === false || user.isEmailVerified) {
    return false;
  }

  const otp = createOtp();
  user.emailVerificationOtpHash = await hashOtp(otp);
  user.emailVerificationOtpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MS);
  user.emailVerificationOtpAttempts = 0;
  await user.save();

  return safeSendEmailVerificationOtp(email, otp);
};

const verifyEmail = async ({ email, otp }) => {
  const user = await User.findOne({ email }).select("+emailVerificationOtpHash");

  if (!user || user.isActive === false) {
    throw createError(400, "OTP đã hết hạn hoặc không hợp lệ");
  }

  if (user.isEmailVerified) {
    throw createError(409, "Email đã được xác minh");
  }

  assertOtpUsable(
    user.emailVerificationOtpHash,
    user.emailVerificationOtpExpiresAt,
    user.emailVerificationOtpAttempts,
    "Bạn đã nhập sai OTP quá nhiều lần, vui lòng yêu cầu mã mới"
  );

  const otpMatches = await bcrypt.compare(otp, user.emailVerificationOtpHash);

  if (!otpMatches) {
    await User.updateOne(
      { _id: user._id },
      { $inc: { emailVerificationOtpAttempts: 1 } }
    );
    throw createError(400, "OTP không đúng");
  }

  user.isEmailVerified = true;
  user.emailVerificationOtpHash = null;
  user.emailVerificationOtpExpiresAt = null;
  user.emailVerificationOtpAttempts = 0;
  await user.save();

  return {
    authUser: user,
    user: authHelper.sanitizeUser(user)
  };
};

const requestPasswordReset = async (email) => {
  const user = await User.findOne({ email }).select("+passwordResetOtpHash");

  if (!user || user.isActive === false || !user.isEmailVerified) {
    return;
  }

  const otp = createOtp();
  user.passwordResetOtpHash = await hashOtp(otp);
  user.passwordResetOtpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MS);
  user.passwordResetOtpAttempts = 0;
  await user.save();

  await safeSendPasswordResetOtp(email, otp);
};

const resetPassword = async ({ email, otp, newPassword }) => {
  const user = await User.findOne({ email }).select("+passwordHash +passwordResetOtpHash");

  if (!user || user.isActive === false || !user.isEmailVerified) {
    throw createError(400, "OTP đã hết hạn hoặc không hợp lệ");
  }

  assertOtpUsable(
    user.passwordResetOtpHash,
    user.passwordResetOtpExpiresAt,
    user.passwordResetOtpAttempts,
    "Bạn đã nhập sai OTP quá nhiều lần, vui lòng yêu cầu mã mới"
  );

  const otpMatches = await bcrypt.compare(otp, user.passwordResetOtpHash);

  if (!otpMatches) {
    await User.updateOne(
      { _id: user._id },
      { $inc: { passwordResetOtpAttempts: 1 } }
    );
    throw createError(400, "OTP không đúng");
  }

  user.passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
  user.passwordChangedAt = new Date();
  user.passwordResetOtpHash = null;
  user.passwordResetOtpExpiresAt = null;
  user.passwordResetOtpAttempts = 0;
  await user.save();
  await revokeAllUserRefreshTokens(user._id);
};

module.exports = {
  PASSWORD_SALT_ROUNDS,
  issueTokenPair,
  rotateRefreshToken,
  revokeRefreshToken,
  revokeAllUserRefreshTokens,
  registerUser,
  resendEmailVerificationOtp,
  verifyEmail,
  requestPasswordReset,
  resetPassword
};
