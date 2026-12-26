const mongoose = require("mongoose");

const User = require("../models/user.model");
const tokenHelper = require("../helpers/token.helper");
const responseHelper = require("../helpers/response.helper");

const authenticateToken = async (req, res, next) => {
  try {
    const token = tokenHelper.extractFromRequest(req);

    if (!token) {
      return res.status(401).json(responseHelper.error("Token không được cung cấp"));
    }

    const decoded = tokenHelper.validateToken(token);
    if (!decoded) {
      return res.status(401).json(responseHelper.error("Token không hợp lệ hoặc đã hết hạn"));
    }

    if (!mongoose.isValidObjectId(decoded.sub)) {
      return res.status(401).json(responseHelper.error("Token không hợp lệ hoặc đã hết hạn"));
    }

    const user = await User.findById(decoded.sub).lean();
    if (!user || user.isActive === false) {
      return res.status(401).json(responseHelper.error("Tài khoản không tồn tại hoặc đã bị xóa"));
    }

    if (user.isEmailVerified === false) {
      return res.status(403).json(responseHelper.error("Email chưa được xác minh"));
    }

    if (user.passwordChangedAt && decoded.iat && user.passwordChangedAt.getTime() > decoded.iat * 1000) {
      return res.status(401).json(responseHelper.error("Token không hợp lệ hoặc đã hết hạn"));
    }

    req.user = {
      _id: user._id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      avatarUrl: user.avatarUrl || "",
      role: user.role || "user",
      preferences: user.preferences,
      preferredTypes: user.preferredTypes || [],
      preferredAttributes: user.preferredAttributes || [],
      preferredEnvironment: user.preferredEnvironment || "any",
      favoritePlaces: user.favoritePlaces || [],
      isActive: user.isActive !== false,
      isEmailVerified: user.isEmailVerified !== false
    };
    next();
  } catch (error) {
    next(error);
  }
};

module.exports = authenticateToken;
