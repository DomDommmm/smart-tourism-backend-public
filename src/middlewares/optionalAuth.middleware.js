const mongoose = require("mongoose");

const User = require("../models/user.model");
const tokenHelper = require("../helpers/token.helper");

const optionalAuthenticateToken = async (req, _res, next) => {
  try {
    const token = tokenHelper.extractFromRequest(req);
    if (!token) return next();

    const decoded = tokenHelper.validateToken(token);
    if (!decoded || !mongoose.isValidObjectId(decoded.sub)) {
      return next();
    }

    const user = await User.findById(decoded.sub).lean();
    if (!user || user.isActive === false) {
      return next();
    }

    if (user.passwordChangedAt && decoded.iat && user.passwordChangedAt.getTime() > decoded.iat * 1000) {
      return next();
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
      isActive: user.isActive !== false
    };

    next();
  } catch (error) {
    next(error);
  }
};

module.exports = optionalAuthenticateToken;
