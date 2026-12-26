const mongoose = require("mongoose");

const responseHelper = require("../helpers/response.helper");
const authHelper = require("../helpers/auth.helper");
const validationHelper = require("../helpers/validation.helper");
const { serializePlace } = require("../helpers/placeResponse.helper");
const User = require("../models/user.model");
const Place = require("../models/place.model");
const Payment = require("../models/payment.model");
const CommunityPost = require("../models/communityPost.model");

const FORBIDDEN_PREFERENCE_KEY_PATTERN = /(^\$)|\./;

const isPlainObject = (value) => (
  value !== null &&
  typeof value === "object" &&
  !Array.isArray(value) &&
  !(value instanceof Date)
);

const sanitizePreferencesPatch = (value) => {
  if (!isPlainObject(value)) return {};

  return Object.entries(value).reduce((sanitized, [key, childValue]) => {
    if (FORBIDDEN_PREFERENCE_KEY_PATTERN.test(key)) return sanitized;

    if (isPlainObject(childValue)) {
      sanitized[key] = sanitizePreferencesPatch(childValue);
      return sanitized;
    }

    if (Array.isArray(childValue)) {
      sanitized[key] = childValue
        .filter((item) => ["string", "number", "boolean"].includes(typeof item))
        .slice(0, 50);
      return sanitized;
    }

    if (["string", "number", "boolean"].includes(typeof childValue) || childValue === null) {
      sanitized[key] = childValue;
    }

    return sanitized;
  }, {});
};

const mergeDeep = (base = {}, patch = {}) => {
  const next = { ...base };

  Object.entries(patch).forEach(([key, value]) => {
    if (isPlainObject(value) && isPlainObject(next[key])) {
      next[key] = mergeDeep(next[key], value);
      return;
    }

    next[key] = value;
  });

  return next;
};

const normalizeAvatarUrl = (value) => {
  if (value === undefined) return undefined;
  if (value === null || value === "") return "";
  if (typeof value !== "string") return null;

  const avatarUrl = value.trim();
  if (!avatarUrl) return "";
  if (avatarUrl.length > 1000) return null;

  try {
    const parsedUrl = new URL(avatarUrl);
    return ["http:", "https:"].includes(parsedUrl.protocol) ? avatarUrl : null;
  } catch (_error) {
    return null;
  }
};

const getPreferencePatchFromBody = (body = {}) => {
  const source = isPlainObject(body.preferences) ? body.preferences : body;

  return sanitizePreferencesPatch({
    language: source.language,
    notificationPreferences: source.notificationPreferences,
    privacySettings: source.privacySettings
  });
};

const buildValidatedPreferenceUpdate = (validated = {}) => {
  const update = {};

  if (validated.preferredTypes !== undefined) {
    update.preferredTypes = validated.preferredTypes;
  }

  if (validated.preferredAttributes !== undefined) {
    update.preferredAttributes = validated.preferredAttributes;
  }

  if (validated.preferredEnvironment !== undefined) {
    update.preferredEnvironment = validated.preferredEnvironment;
  }

  if (validated.preferences) {
    for (const [key, value] of Object.entries(validated.preferences)) {
      update[`preferences.${key}`] = value;
    }
  }

  return update;
};

const getProfile = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id).lean();

    if (!user) {
      return res.status(404).json(responseHelper.error("User not found"));
    }

    return res.status(200).json(
      responseHelper.success("Profile retrieved successfully", authHelper.sanitizeUser(user))
    );
  } catch (error) {
    next(error);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const name = typeof req.body.name === "string" ? req.body.name.trim() : undefined;
    const phone = typeof req.body.phone === "string" ? req.body.phone.trim() : undefined;
    const avatarUrl = normalizeAvatarUrl(req.body.avatarUrl);
    const updates = {};

    if (name !== undefined) {
      if (!validationHelper.isValidName(name)) {
        return res.status(400).json(responseHelper.error("Name must be at least 2 characters"));
      }
      updates.name = name;
    }

    if (phone !== undefined) {
      if (phone.length > 30) {
        return res.status(400).json(responseHelper.error("Phone number must be at most 30 characters"));
      }
      updates.phone = phone;
    }

    if (avatarUrl !== undefined) {
      if (avatarUrl === null) {
        return res.status(400).json(responseHelper.error("avatarUrl must be a valid http(s) URL"));
      }
      updates.avatarUrl = avatarUrl;
    }

    if (Object.keys(updates).length === 0) {
      return res.status(400).json(responseHelper.error("No profile fields provided"));
    }

    const user = await User.findByIdAndUpdate(req.user._id, updates, {
      new: true,
      runValidators: true
    }).lean();

    if (!user) {
      return res.status(404).json(responseHelper.error("User not found"));
    }

    return res.status(200).json(
      responseHelper.success("Profile updated successfully", authHelper.sanitizeUser(user))
    );
  } catch (error) {
    next(error);
  }
};

const updatePreferences = async (req, res, next) => {
  try {
    const validation = validationHelper.validateUserPreferencesInput(req.body);
    const flexiblePreferencePatch = getPreferencePatchFromBody(req.body);
    const hasFlexiblePatch = Object.keys(flexiblePreferencePatch).length > 0;

    if (!validation.isValid && !hasFlexiblePatch) {
      return res.status(400).json(responseHelper.error(validation.errors.join(", ")));
    }

    const update = validation.isValid
      ? buildValidatedPreferenceUpdate(validation.validated)
      : {};

    if (hasFlexiblePatch) {
      const currentUser = await User.findById(req.user._id).select("preferences").lean();
      if (!currentUser) {
        return res.status(404).json(responseHelper.error("User not found"));
      }
      update.preferences = mergeDeep(currentUser.preferences || {}, flexiblePreferencePatch);
    }

    if (Object.keys(update).length === 0) {
      return res.status(400).json(responseHelper.error("At least one preference field is required"));
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: update },
      { new: true, runValidators: true }
    ).lean();

    return res.status(200).json(
      responseHelper.success("Preferences updated successfully", {
        user: authHelper.sanitizeUser(user),
        preferences: user.preferences || {}
      })
    );
  } catch (error) {
    next(error);
  }
};

const listFavoritePlaces = async (req, res, next) => {
  try {
    const user = await User.findById(req.user._id)
      .select("favoritePlaces")
      .lean();
    const favoriteIds = (user?.favoritePlaces || []).map((id) => id.toString());

    if (favoriteIds.length === 0) {
      return res.status(200).json(responseHelper.success("Favorite places retrieved successfully", []));
    }

    const places = await Place.find({ _id: { $in: favoriteIds } }).lean();
    const placesById = new Map(places.map((place) => [place._id.toString(), place]));
    const orderedPlaces = favoriteIds
      .map((id) => placesById.get(id))
      .filter(Boolean)
      .map((place) => serializePlace(place));

    return res.status(200).json(
      responseHelper.success("Favorite places retrieved successfully", orderedPlaces)
    );
  } catch (error) {
    next(error);
  }
};

const addFavoritePlace = async (req, res, next) => {
  try {
    const { placeId } = req.params;
    if (!mongoose.isValidObjectId(placeId)) {
      return res.status(400).json(responseHelper.error("placeId is invalid"));
    }

    const place = await Place.findById(placeId).lean();
    if (!place) {
      return res.status(404).json(responseHelper.error("Place not found"));
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $addToSet: { favoritePlaces: place._id } },
      { new: true, runValidators: true }
    ).lean();

    return res.status(200).json(
      responseHelper.success("Place added to favorites", authHelper.sanitizeUser(user))
    );
  } catch (error) {
    next(error);
  }
};

const removeFavoritePlace = async (req, res, next) => {
  try {
    const { placeId } = req.params;
    if (!mongoose.isValidObjectId(placeId)) {
      return res.status(400).json(responseHelper.error("placeId is invalid"));
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $pull: { favoritePlaces: placeId } },
      { new: true, runValidators: true }
    ).lean();

    return res.status(200).json(
      responseHelper.success("Place removed from favorites", authHelper.sanitizeUser(user))
    );
  } catch (error) {
    next(error);
  }
};

const getInvoices = async (req, res, next) => {
  try {
    const invoices = await Payment.find({ user: req.user._id })
      .select("invoiceNumber txnRef amount plan status createdAt")
      .sort({ createdAt: -1 })
      .lean();

    const mappedInvoices = invoices.map((inv) => ({
      id: inv._id.toString(),
      invoiceNumber: inv.invoiceNumber,
      txnRef: inv.txnRef,
      amount: inv.amount,
      plan: inv.plan,
      status: inv.status === "paid" ? "Accepted" : inv.status === "cancelled" || inv.status === "failed" ? "Cancelled" : "Waiting for complete",
      createdAt: inv.createdAt
    }));

    return res.status(200).json(
      responseHelper.success("Invoices retrieved successfully", mappedInvoices)
    );
  } catch (error) {
    next(error);
  }
};

const serializePublicUser = (user) => ({
  id: user._id?.toString?.() || user.id,
  name: user.name || "",
  avatarUrl: user.avatarUrl || "",
  role: user.role || "user",
  preferredTypes: user.preferredTypes || [],
  preferredAttributes: user.preferredAttributes || [],
  preferredEnvironment: user.preferredEnvironment || "any",
  createdAt: user.createdAt
});

const getPublicProfile = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json(responseHelper.error("userId format is invalid"));
    }

    const user = await User.findOne({ _id: userId, isActive: { $ne: false } })
      .select("name avatarUrl role preferredTypes preferredAttributes preferredEnvironment createdAt")
      .lean();

    if (!user || user.isActive === false) {
      return res.status(404).json(responseHelper.error("User not found"));
    }

    return res.status(200).json(
      responseHelper.success("Public profile retrieved successfully", serializePublicUser(user))
    );
  } catch (error) {
    next(error);
  }
};

const getPublicProfileStats = async (req, res, next) => {
  try {
    const { userId } = req.params;
    if (!mongoose.isValidObjectId(userId)) {
      return res.status(400).json(responseHelper.error("userId format is invalid"));
    }

    const userExists = await User.exists({ _id: userId, isActive: { $ne: false } });
    if (!userExists) {
      return res.status(404).json(responseHelper.error("User not found"));
    }

    const [stats] = await CommunityPost.aggregate([
      { $match: { author: new mongoose.Types.ObjectId(userId) } },
      {
        $group: {
          _id: "$author",
          totalPosts: { $sum: 1 },
          totalLikesReceived: { $sum: { $size: { $ifNull: ["$likes", []] } } },
          totalCommentsReceived: { $sum: { $size: { $ifNull: ["$comments", []] } } }
        }
      }
    ]);

    return res.status(200).json(
      responseHelper.success("Public profile stats retrieved successfully", {
        totalPosts: stats?.totalPosts || 0,
        totalLikesReceived: stats?.totalLikesReceived || 0,
        totalCommentsReceived: stats?.totalCommentsReceived || 0
      })
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProfile,
  getPublicProfile,
  getPublicProfileStats,
  updateProfile,
  updatePreferences,
  listFavoritePlaces,
  addFavoritePlace,
  removeFavoritePlace,
  getInvoices
};
