const mongoose = require("mongoose");

const Feedback = require("../models/feedback.model");
const Place = require("../models/place.model");
const User = require("../models/user.model");

const ASPECT_KEYS = [
  "quiet",
  "wifi",
  "spacious",
  "service",
  "view",
  "food_quality",
  "ambiance"
];

const MIN_RATED_PLACES_FOR_LEARNING = 5;
const LIKED_RATING_THRESHOLD = 4;
const NEUTRAL_PREFERENCE = 0.5;

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const normalizeAspectScore = (value) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return NEUTRAL_PREFERENCE;
  return clamp01(numeric > 1 ? numeric / 100 : numeric);
};

const buildNeutralPreferences = () => (
  Object.fromEntries(ASPECT_KEYS.map((key) => [key, NEUTRAL_PREFERENCE]))
);

const getLatestFeedbackByPlace = async (userId) => {
  const feedbacks = await Feedback.find({ user: userId })
    .sort({ createdAt: -1 })
    .lean();

  const latestByPlace = new Map();
  for (const feedback of feedbacks) {
    const placeId = String(feedback.placeId || "").trim();
    if (!placeId || latestByPlace.has(placeId)) continue;
    latestByPlace.set(placeId, feedback);
  }

  return [...latestByPlace.values()];
};

const findPlacesForFeedbackIds = async (placeIds) => {
  const objectIds = placeIds
    .filter((placeId) => mongoose.isValidObjectId(placeId))
    .map((placeId) => new mongoose.Types.ObjectId(placeId));

  const queryParts = [];
  if (objectIds.length > 0) {
    queryParts.push({ _id: { $in: objectIds } });
  }
  if (placeIds.length > 0) {
    queryParts.push({ googlePlaceId: { $in: placeIds } });
  }

  if (queryParts.length === 0) return [];
  return Place.find({ $or: queryParts }).select("aspectScores").lean();
};

const averagePlaceAspectScores = (places) => {
  if (!places.length) return buildNeutralPreferences();

  const sums = buildNeutralPreferences();
  for (const key of ASPECT_KEYS) {
    sums[key] = 0;
  }

  for (const place of places) {
    for (const key of ASPECT_KEYS) {
      sums[key] += normalizeAspectScore(place.aspectScores?.[key]);
    }
  }

  return Object.fromEntries(
    ASPECT_KEYS.map((key) => [key, Number((sums[key] / places.length).toFixed(4))])
  );
};

const updateUserPreferencesFromLikedPlaces = async (userId) => {
  const latestFeedbacks = await getLatestFeedbackByPlace(userId);
  const likedPlaceIds = latestFeedbacks
    .filter((feedback) => Number(feedback.rating) >= LIKED_RATING_THRESHOLD)
    .map((feedback) => String(feedback.placeId).trim())
    .filter(Boolean);

  const likedPlaces = await findPlacesForFeedbackIds(likedPlaceIds);
  const hasEnoughSignal = likedPlaces.length >= MIN_RATED_PLACES_FOR_LEARNING;
  const nextPreferences = hasEnoughSignal
    ? averagePlaceAspectScores(likedPlaces)
    : buildNeutralPreferences();

  const preferenceUpdate = Object.fromEntries(
    ASPECT_KEYS.map((key) => [`preferences.${key}`, nextPreferences[key]])
  );

  await User.findByIdAndUpdate(
    userId,
    { $set: preferenceUpdate },
    { runValidators: true }
  );

  return {
    learned: hasEnoughSignal,
    likedPlaceCount: likedPlaceIds.length,
    learnedPlaceCount: likedPlaces.length,
    minRequired: MIN_RATED_PLACES_FOR_LEARNING,
    preferences: nextPreferences
  };
};

module.exports = {
  ASPECT_KEYS,
  LIKED_RATING_THRESHOLD,
  MIN_RATED_PLACES_FOR_LEARNING,
  updateUserPreferencesFromLikedPlaces
};
