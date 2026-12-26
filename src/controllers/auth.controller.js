const bcrypt = require("bcryptjs");
const crypto = require("crypto");

const User = require("../models/user.model");
const authService = require("../services/auth/auth.service");
const tokenHelper = require("../helpers/token.helper");
const responseHelper = require("../helpers/response.helper");
const validationHelper = require("../helpers/validation.helper");

const PASSWORD_SALT_ROUNDS = 10;
const PERSONAL_CODE_EXPIRY_MS = 5 * 60 * 1000;
const FORGOT_PASSWORD_RESPONSE = "Nếu email tồn tại, mã OTP đặt lại mật khẩu đã được gửi";
const REFRESH_TOKEN_COOKIE_NAME = process.env.REFRESH_TOKEN_COOKIE_NAME || "refreshToken";

const normalizeOtp = (otp) => (otp === undefined || otp === null ? "" : String(otp).trim());
const isValidOtp = (otp) => typeof otp === "string" && /^\d{6}$/.test(otp.trim());

const getRefreshCookieSameSite = () => (
  process.env.REFRESH_TOKEN_COOKIE_SAMESITE ||
  (process.env.NODE_ENV === "production" ? "none" : "lax")
);

const getRefreshCookieOptions = () => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: getRefreshCookieSameSite(),
  path: "/api/auth",
  maxAge: tokenHelper.REFRESH_TOKEN_EXPIRY_SECONDS * 1000
});

const setRefreshTokenCookie = (res, refreshToken) => {
  res.cookie(REFRESH_TOKEN_COOKIE_NAME, refreshToken, getRefreshCookieOptions());
};

const clearRefreshTokenCookie = (res) => {
  const { maxAge: _maxAge, ...options } = getRefreshCookieOptions();
  res.clearCookie(REFRESH_TOKEN_COOKIE_NAME, options);
};

const serializeAuthSession = (tokenPair) => ({
  token: tokenPair.accessToken,
  accessToken: tokenPair.accessToken,
  expiresIn: tokenPair.expiresIn,
  user: tokenPair.user
});

const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;
    const validation = validationHelper.validateRegisterInput({ name, email, password });

    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const normalizedEmail = validation.normalizedEmail;
    const result = await authService.registerUser({
      name,
      email: normalizedEmail,
      password
    });

    return res.status(201).json(
      responseHelper.success(
        result.emailSent
          ? "Đăng ký thành công, vui lòng xác minh email"
          : "Đăng ký thành công nhưng chưa gửi được OTP, vui lòng yêu cầu gửi lại mã",
        {
          user: result.user,
          emailSent: result.emailSent,
          requiresEmailVerification: true
        }
      )
    );
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json(responseHelper.error("Email đã được sử dụng"));
    }
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const validation = validationHelper.validateLoginInput({ email, password });

    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const user = await User.findOne({ email: validation.normalizedEmail }).select("+passwordHash");

    if (!user || user.isActive === false || !user.passwordHash) {
      return res.status(401).json(responseHelper.error("Email hoặc mật khẩu không đúng"));
    }

    const passwordMatches = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatches) {
      return res.status(401).json(responseHelper.error("Email hoặc mật khẩu không đúng"));
    }

    if (user.isEmailVerified === false) {
      return res.status(403).json(
        responseHelper.error("Email chưa được xác minh, vui lòng nhập OTP xác minh email")
      );
    }

    const tokenPair = await authService.issueTokenPair(user, req);
    setRefreshTokenCookie(res, tokenPair.refreshToken);

    return res.status(200).json(
      responseHelper.success("Đăng nhập thành công", serializeAuthSession(tokenPair))
    );
  } catch (error) {
    next(error);
  }
};

const logout = async (req, res, next) => {
  try {
    const token = tokenHelper.extractFromRequest(req);
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];

    if (token) {
      const decoded = tokenHelper.validateToken(token);
      if (decoded) {
        const expiryTime = decoded.expiresAt || Date.now() + tokenHelper.ACCESS_TOKEN_EXPIRY_SECONDS * 1000;
        tokenHelper.blacklistToken(token, expiryTime);
      }
    }

    await authService.revokeRefreshToken(refreshToken);
    clearRefreshTokenCookie(res);

    return res.status(200).json(responseHelper.success("Đăng xuất thành công"));
  } catch (error) {
    next(error);
  }
};

const refresh = async (req, res, next) => {
  try {
    const refreshToken = req.cookies?.[REFRESH_TOKEN_COOKIE_NAME];
    const tokenPair = await authService.rotateRefreshToken(refreshToken, req);
    setRefreshTokenCookie(res, tokenPair.refreshToken);

    return res.status(200).json(
      responseHelper.success("Token đã được làm mới", serializeAuthSession(tokenPair))
    );
  } catch (error) {
    next(error);
  }
};

const generatePersonalCode = async (req, res, next) => {
  try {
    const personalCode = crypto.randomInt(100000, 1000000).toString();
    const expiresAt = new Date(Date.now() + PERSONAL_CODE_EXPIRY_MS);
    const personalCodeHash = await bcrypt.hash(personalCode, PASSWORD_SALT_ROUNDS);

    await User.updateOne(
      { _id: req.user._id },
      {
        personalCodeHash,
        personalCodeExpiresAt: expiresAt
      }
    );

    return res.status(200).json(
      responseHelper.success("Tạo mã 2FA thành công", {
        personalCode,
        expiresAt: expiresAt.toISOString(),
        expiresInSeconds: PERSONAL_CODE_EXPIRY_MS / 1000
      })
    );
  } catch (error) {
    next(error);
  }
};

const verifyEmail = async (req, res, next) => {
  try {
    const email = validationHelper.normalizeEmail(req.body.email);
    const otp = normalizeOtp(req.body.otp);

    if (!validationHelper.isValidEmail(email)) {
      return res.status(400).json(responseHelper.error("Email format is invalid"));
    }

    if (!isValidOtp(otp)) {
      return res.status(400).json(responseHelper.error("OTP must be a 6-digit code"));
    }

    const result = await authService.verifyEmail({ email, otp });
    const tokenPair = await authService.issueTokenPair(result.authUser, req);
    setRefreshTokenCookie(res, tokenPair.refreshToken);

    return res.status(200).json(
      responseHelper.success("Xác minh email thành công", serializeAuthSession(tokenPair))
    );
  } catch (error) {
    next(error);
  }
};

const resendVerificationOtp = async (req, res, next) => {
  try {
    const email = validationHelper.normalizeEmail(req.body.email);

    if (!validationHelper.isValidEmail(email)) {
      return res.status(400).json(responseHelper.error("Email format is invalid"));
    }

    await authService.resendEmailVerificationOtp(email);

    return res.status(200).json(responseHelper.success("Nếu email cần xác minh, mã OTP đã được gửi"));
  } catch (error) {
    next(error);
  }
};

const forgotPassword = async (req, res, next) => {
  try {
    const email = validationHelper.normalizeEmail(req.body.email);

    if (!validationHelper.isValidEmail(email)) {
      return res.status(400).json(responseHelper.error("Email format is invalid"));
    }

    await authService.requestPasswordReset(email);

    return res.status(200).json(responseHelper.success(FORGOT_PASSWORD_RESPONSE));
  } catch (error) {
    next(error);
  }
};

const resetPassword = async (req, res, next) => {
  try {
    const email = validationHelper.normalizeEmail(req.body.email);
    const otp = normalizeOtp(req.body.otp);
    const { newPassword, confirmNewPassword } = req.body;

    if (!validationHelper.isValidEmail(email)) {
      return res.status(400).json(responseHelper.error("Email format is invalid"));
    }

    if (!isValidOtp(otp)) {
      return res.status(400).json(responseHelper.error("OTP must be a 6-digit code"));
    }

    if (!validationHelper.isValidPassword(newPassword)) {
      return res.status(400).json(responseHelper.error("New password must be at least 6 characters"));
    }

    if (confirmNewPassword !== undefined && newPassword !== confirmNewPassword) {
      return res.status(400).json(responseHelper.error("New password confirmation does not match"));
    }

    await authService.resetPassword({ email, otp, newPassword });

    return res.status(200).json(responseHelper.success("Password reset successfully"));
  } catch (error) {
    next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmNewPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json(responseHelper.error("Current password and new password are required"));
    }

    if (!validationHelper.isValidPassword(newPassword)) {
      return res.status(400).json(responseHelper.error("New password must be at least 6 characters"));
    }

    if (newPassword === currentPassword) {
      return res.status(400).json(responseHelper.error("New password must be different from current password"));
    }

    if (confirmNewPassword !== undefined && newPassword !== confirmNewPassword) {
      return res.status(400).json(responseHelper.error("New password confirmation does not match"));
    }

    const user = await User.findById(req.user._id).select("+passwordHash");
    if (!user || !user.passwordHash) {
      return res.status(404).json(responseHelper.error("User not found"));
    }

    const passwordMatches = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!passwordMatches) {
      return res.status(401).json(responseHelper.error("Current password is incorrect"));
    }

    user.passwordHash = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
    user.passwordChangedAt = new Date();
    await user.save();
    await authService.revokeAllUserRefreshTokens(user._id);

    return res.status(200).json(responseHelper.success("Password updated successfully"));
  } catch (error) {
    next(error);
  }
};

module.exports = {
  register,
  login,
  logout,
  refresh,
  verifyEmail,
  resendVerificationOtp,
  forgotPassword,
  resetPassword,
  generatePersonalCode,
  changePassword
};
