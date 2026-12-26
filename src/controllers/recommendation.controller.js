const mongoose = require("mongoose");

const Place = require("../models/place.model");
const Feedback = require("../models/feedback.model");
const recommendationService = require("../services/recommendation.service");
const preferenceLearningService = require("../services/preferenceLearning.service");
const userIntentService = require("../services/ai/userIntent.service");
const responseHelper = require("../helpers/response.helper");
const validationHelper = require("../helpers/validation.helper");
const { serializePlace } = require("../helpers/placeResponse.helper");
const { SCORING } = require("../utils/constants");

const DEFAULT_RADIUS_KM = 3;
const MAX_RADIUS_KM = 50;
const MAX_LIMIT = 50;

const getCurrentUserResponse = (req) => ({ id: req.user._id.toString() });

const buildWeatherContextFallback = (query) => ({
  weather: {
    condition: query.weather || "clear",
    rainfall: 0,
    uvIndex: 5,
    isFallback: true
  },
  weights: SCORING.DEFAULT_WEIGHTS,
  timestamp: new Date()
});

const pickPreferenceWeights = (query) => ({
  quiet: query.quiet,
  wifi: query.wifi,
  spacious: query.spacious,
  service: query.service,
  view: query.view,
  food_quality: query.food_quality,
  ambiance: query.ambiance
});

const pickTypeFilters = (query) => {
  const rawTypes = Array.isArray(query.type)
    ? query.type
    : String(query.type || "")
      .split(",");

  return rawTypes
    .map((type) => type.trim())
    .filter(Boolean);
};

const pickAttributeFilters = (query) => {
  const rawAttributes = Array.isArray(query.attributes)
    ? query.attributes
    : String(query.attributes || "")
      .split(",");

  return rawAttributes
    .map((attr) => attr.trim())
    .filter(Boolean);
};

const analyzeIntent = async (req, res, next) => {
  try {
    const validation = validationHelper.validateIntentPromptInput(req.body);
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const analysis = await userIntentService.analyzePrompt(validation.validated.prompt);

    return res.status(200).json(
      responseHelper.success("User intent analyzed", analysis)
    );
  } catch (error) {
    next(error);
  }
};

const getRecommendations = async (req, res, next) => {
  try {
    const { lat, lng, radius = DEFAULT_RADIUS_KM, limit = 10, intent = "coffee" } = req.query;

    const validation = validationHelper.validateRecommendationQuery({ lat, lng, radius, limit });
    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const userLat = Number(lat);
    const userLng = Number(lng);
    const radiusKm = Number(radius) || DEFAULT_RADIUS_KM;
    const limitNum = Number(limit) || 10;
    const weatherContext = req.weatherContext || buildWeatherContextFallback(req.query);
    const preferenceWeights = pickPreferenceWeights(req.query);
    const types = pickTypeFilters(req.query);
    const attributes = pickAttributeFilters(req.query);

    const recommendations = await recommendationService.getRecommendations(
      userLat,
      userLng,
      weatherContext,
      {
        radius: radiusKm,
        limit: limitNum,
        intent,
        user: req.user || {},
        preferenceWeights,
        filters: { types, attributes }
      }
    );

    return res.status(200).json(
      responseHelper.success("Danh sách gợi ý địa điểm", recommendations, {
        total: recommendations.length,
        radius: radiusKm,
        filters: { types, attributes },
        userLocation: { lat: userLat, lng: userLng },
        weather: weatherContext.weather,
        scoringVersion: "v2.0-db-vector",
        scoringFormula: "preference*alpha + rating*beta + distance*gamma - penalty",
        weightAliases: {
          alpha: "preference",
          beta: "rating",
          gamma: "distance"
        }
      })
    );
  } catch (error) {
    next(error);
  }
};

const getPlaceDetails = async (req, res, next) => {
  try {
    const { placeId } = req.params;

    if (!mongoose.isValidObjectId(placeId)) {
      return res.status(400).json(responseHelper.error("placeId format không hợp lệ"));
    }

    const place = await Place.findById(placeId).lean();
    if (!place) {
      return res.status(404).json(responseHelper.error("Địa điểm không tồn tại"));
    }

    return res.status(200).json(
      responseHelper.success(
        "Chi tiết địa điểm",
        serializePlace(place, {
          includeReviews: true,
          includeClassification: true
        })
      )
    );
  } catch (error) {
    next(error);
  }
};

const saveFeedback = async (req, res, next) => {
  try {
    const { placeId, rating, clicked, visitedDuration } = req.body;
    const validation = validationHelper.validateFeedbackInput({
      placeId,
      rating,
      clicked,
      visitedDuration
    });

    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const existingFeedback = await Feedback.findOne({
      user: req.user._id,
      placeId: validation.validated.placeId,
      createdAt: { $gte: startOfToday }
    }).lean();

    if (existingFeedback) {
      return res.status(409).json(
        responseHelper.error("Bạn đã gửi feedback cho địa điểm này hôm nay. Vui lòng thử lại sau 24 giờ")
      );
    }

    const feedback = await Feedback.create({
      user: req.user._id,
      placeId: validation.validated.placeId,
      rating: validation.validated.rating,
      clicked: validation.validated.clicked,
      visitedDuration: validation.validated.visitedDuration,
      feedbackDate: startOfToday
    });
    const preferenceLearning = await preferenceLearningService.updateUserPreferencesFromLikedPlaces(req.user._id);

    return res.status(201).json(
      responseHelper.success("Feedback đã được lưu", {
        id: feedback._id.toString(),
        user: getCurrentUserResponse(req),
        placeId: feedback.placeId,
        rating: feedback.rating,
        clicked: feedback.clicked,
        visitedDuration: feedback.visitedDuration,
        createdAt: feedback.createdAt,
        preferenceLearning
      })
    );
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json(
        responseHelper.error("Bạn đã gửi feedback cho địa điểm này hôm nay. Vui lòng thử lại sau 24 giờ")
      );
    }
    next(error);
  }
};

const addPlaceReview = async (req, res, next) => {
  try {
    const { placeId } = req.params;
    const { rating, comment } = req.body;

    if (!mongoose.isValidObjectId(placeId)) {
      return res.status(400).json(responseHelper.error("Invalid placeId format"));
    }

    const ratingNum = Number(rating);
    if (isNaN(ratingNum) || ratingNum < 1 || ratingNum > 5) {
      return res.status(400).json(responseHelper.error("Rating must be an integer between 1 and 5"));
    }

    if (!comment || typeof comment !== "string" || comment.trim().length === 0) {
      return res.status(400).json(responseHelper.error("Review comment cannot be empty"));
    }

    const place = await Place.findById(placeId);
    if (!place) {
      return res.status(404).json(responseHelper.error("Place not found"));
    }

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    // Save/update user feedback rating for recommendation system
    await Feedback.findOneAndUpdate(
      { user: req.user._id, placeId, feedbackDate: startOfToday },
      { rating: Math.round(ratingNum), clicked: true, visitedDuration: 0 },
      { upsert: true, new: true }
    );
    const preferenceLearning = await preferenceLearningService.updateUserPreferencesFromLikedPlaces(req.user._id);

    // Format the review: "⭐ [rating]/5 | [User Name]: [Comment]"
    const formattedReview = `⭐ ${Math.round(ratingNum)}/5 | ${req.user.name || "User"}: ${comment.trim()}`;

    // Update reviews array directly using findOneAndUpdate to bypass validation of other fields (e.g. tags)
    const updatedPlace = await Place.findOneAndUpdate(
      { _id: placeId },
      {
        $push: {
          reviews: {
            $each: [formattedReview],
            $position: 0,
            $slice: 20
          }
        }
      },
      { new: true }
    );

    return res.status(200).json(
      responseHelper.success("Your review has been submitted successfully", {
        review: formattedReview,
        reviews: updatedPlace.reviews,
        preferenceLearning
      })
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  analyzeIntent,
  getRecommendations,
  getPlaceDetails,
  saveFeedback,
  addPlaceReview
};
