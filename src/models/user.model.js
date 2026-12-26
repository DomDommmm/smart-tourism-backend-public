const mongoose = require("mongoose");
const { PLACE_TYPE_ENUM, PLACE_ATTRIBUTE_ENUM } = require("../utils/placeTaxonomy");

const USER_ENVIRONMENT_ENUM = ["any", "indoor", "outdoor", "mixed"];

const preferenceSchema = new mongoose.Schema(
  {
    quiet: { type: Number, default: 0.5, min: 0, max: 1 },
    wifi: { type: Number, default: 0.5, min: 0, max: 1 },
    spacious: { type: Number, default: 0.5, min: 0, max: 1 },
    service: { type: Number, default: 0.5, min: 0, max: 1 },
    view: { type: Number, default: 0.5, min: 0, max: 1 },
    food_quality: { type: Number, default: 0.5, min: 0, max: 1 },
    ambiance: { type: Number, default: 0.5, min: 0, max: 1 },
    notificationPreferences: {
      groupLocationUpdates: { type: Boolean, default: true },
      weatherSensitiveRecommendations: { type: Boolean, default: true },
      weeklyTripSummary: { type: Boolean, default: false }
    },
    privacySettings: {
      useIntentText: { type: Boolean, default: true },
      sharePreciseLocation: { type: Boolean, default: true },
      keepGpsTimeline: { type: Boolean, default: true }
    },
    tags: {
      type: Map,
      of: { type: Number, min: 0, max: 1 },
      default: () => ({})
    }
  },
  { _id: false, strict: false }
);

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      index: true
    },
    passwordHash: { type: String, required: true, select: false },
    isEmailVerified: { type: Boolean, default: true, index: true },
    emailVerificationOtpHash: { type: String, select: false, default: null },
    emailVerificationOtpExpiresAt: { type: Date, default: null },
    emailVerificationOtpAttempts: { type: Number, default: 0 },
    passwordResetOtpHash: { type: String, select: false, default: null },
    passwordResetOtpExpiresAt: { type: Date, default: null },
    passwordResetOtpAttempts: { type: Number, default: 0 },
    role: {
      type: String,
      enum: ["user", "plus", "premium", "admin"],
      default: "user",
      index: true
    },
    subscriptionExpiresAt: { type: Date, default: null, index: true },
    isActive: { type: Boolean, default: true, index: true },
    phone: { type: String, trim: true, default: "" },
    avatarUrl: { type: String, trim: true, default: "" },
    personalCodeHash: { type: String, select: false, default: null },
    personalCodeExpiresAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    preferences: { type: preferenceSchema, default: () => ({}) },
    preferredTypes: {
      type: [{
        type: String,
        enum: PLACE_TYPE_ENUM
      }],
      default: []
    },
    preferredAttributes: {
      type: [{
        type: String,
        enum: PLACE_ATTRIBUTE_ENUM
      }],
      default: []
    },
    preferredEnvironment: {
      type: String,
      enum: USER_ENVIRONMENT_ENUM,
      default: "any"
    },
    favoritePlaces: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "Place"
      }],
      default: []
    },
    recentViewedPlaces: {
      type: [{
        place: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Place",
          required: true
        },
        viewedAt: { type: Date, default: Date.now }
      }],
      default: []
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.passwordHash;
        delete ret.personalCodeHash;
        delete ret.personalCodeExpiresAt;
        delete ret.passwordChangedAt;
        delete ret.emailVerificationOtpHash;
        delete ret.emailVerificationOtpExpiresAt;
        delete ret.emailVerificationOtpAttempts;
        delete ret.passwordResetOtpHash;
        delete ret.passwordResetOtpExpiresAt;
        delete ret.passwordResetOtpAttempts;
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret.passwordHash;
        delete ret.personalCodeHash;
        delete ret.personalCodeExpiresAt;
        delete ret.passwordChangedAt;
        delete ret.emailVerificationOtpHash;
        delete ret.emailVerificationOtpExpiresAt;
        delete ret.emailVerificationOtpAttempts;
        delete ret.passwordResetOtpHash;
        delete ret.passwordResetOtpExpiresAt;
        delete ret.passwordResetOtpAttempts;
        delete ret.__v;
        return ret;
      }
    }
  }
);

module.exports = mongoose.model("User", userSchema);
