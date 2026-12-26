const geoService = require("./geo/geo.service");
const cacheService = require("./cache/cache.service");
const absaService = require("./ai/absa.service");
const geohash = require("ngeohash");
const { haversineDistance, distanceDecay } = require("../utils/geo.util");
const { SCORING } = require("../utils/constants");
const { getPlaceCoordinates, serializePlace } = require("../helpers/placeResponse.helper");

const DEFAULT_USER_PREFERENCES = {
  quiet: 0.5,
  wifi: 0.5,
  spacious: 0.5,
  service: 0.5,
  view: 0.5,
  food_quality: 0.5,
  ambiance: 0.5
};

const TAG_INTENT_KEYWORDS = {
  study: ["workspace", "study", "library", "coworking", "coffee", "cafe", "internet"],
  dating: ["romantic", "view", "rooftop", "cafe", "restaurant", "art", "culture", "sightseeing"],
  coffee: ["coffee", "cafe", "food", "restaurant", "bakery", "tea"],
  nightlife: ["nightlife", "bar", "pub", "club", "beer", "lounge", "karaoke", "rooftop"],
  family: ["family", "park", "zoo", "entertainment", "sightseeing", "food", "restaurant"],
  outdoor: ["nature", "beach", "mountain", "park", "adventure", "sightseeing", "outdoor"],
  wellness: ["wellness", "spa", "nature", "beach", "retreat"]
};

const SLIDER_ASPECTS = [
  "quiet",
  "wifi",
  "spacious",
  "service",
  "view",
  "food_quality",
  "ambiance"
];

const clamp01 = (value) => Math.max(0, Math.min(1, value));

const normalizePreferenceValue = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  const numeric = Number(value);
  if (Number.isNaN(numeric)) return undefined;
  return clamp01(numeric > 1 ? numeric / 100 : numeric);
};

const normalizeSliderPreferences = (preferences = {}) => {
  return SLIDER_ASPECTS.reduce((result, key) => {
    const normalized = normalizePreferenceValue(preferences[key]);
    if (normalized !== undefined) {
      result[key] = normalized;
    }
    return result;
  }, {});
};

const buildPreferenceSignature = (preferences) => {
  const entries = Object.entries(preferences);
  if (entries.length === 0) return "intent";

  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}:${value.toFixed(2)}`)
    .join(",");
};

const buildUserPreferenceSignature = (user = {}) => {
  const preferences = user.preferences || {};
  const tagWeights = {
    ...getPreferenceTagWeights(preferences),
    ...getTaxonomyPreferenceWeights(user)
  };
  const entries = [
    ...SLIDER_ASPECTS
      .map((aspect) => [aspect, normalizePreferenceValue(preferences[aspect])])
      .filter(([, value]) => value !== undefined),
    ...Object.entries(tagWeights)
      .map(([tag, value]) => [`tag:${normalizeTag(tag)}`, normalizePreferenceValue(value)])
      .filter(([, value]) => value !== undefined),
    ...(user.preferredEnvironment && user.preferredEnvironment !== "any"
      ? [["environment", user.preferredEnvironment]]
      : [])
  ];

  if (entries.length === 0) return "neutral";

  return entries
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}:${typeof value === "number" ? value.toFixed(2) : value}`)
    .join(",");
};

const buildFilterSignature = (filters = {}) => {
  const types = Array.isArray(filters.types) ? filters.types.filter(Boolean) : [];
  if (types.length === 0) return "all";
  return types
    .map(normalizeTag)
    .sort()
    .join(",");
};

const normalizeTag = (value) => {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
};

const getPreferenceTagWeights = (preferences = {}) => {
  const rawTagWeights = preferences.tags;
  if (!rawTagWeights) return {};

  if (rawTagWeights instanceof Map) {
    return Object.fromEntries(rawTagWeights);
  }

  if (typeof rawTagWeights === "object") {
    return rawTagWeights;
  }

  return {};
};

const getTaxonomyPreferenceWeights = (user = {}) => {
  const weights = {};
  const preferredTypes = Array.isArray(user.preferredTypes) ? user.preferredTypes : [];
  const preferredAttributes = Array.isArray(user.preferredAttributes)
    ? user.preferredAttributes
    : [];

  for (const type of preferredTypes) {
    const normalized = normalizeTag(type);
    if (normalized) weights[normalized] = 1;
  }

  for (const attribute of preferredAttributes) {
    const normalized = normalizeTag(attribute);
    if (normalized) weights[normalized] = 1;
  }

  return weights;
};

const getPlaceScoringTags = (place) => {
  const tagSources = [
    place.type,
    place.attributes,
    place.tags,
    place.aiKeywords
  ];

  const tagsByKey = new Map();
  for (const tag of tagSources.flat().filter(Boolean)) {
    const normalized = normalizeTag(tag);
    if (normalized && !tagsByKey.has(normalized)) {
      tagsByKey.set(normalized, String(tag));
    }
  }

  return [...tagsByKey.entries()].map(([key, label]) => ({ key, label }));
};

const getIntentTagScore = (tagKey, intent) => {
  const keywords = TAG_INTENT_KEYWORDS[intent] || [];
  if (keywords.length === 0) return 0.5;

  return keywords.some((keyword) => tagKey.includes(normalizeTag(keyword))) ? 1 : 0.5;
};

const hasIndoorEnvironment = (place) => (
  place.environmentType === "indoor" || place.environmentType === "mixed"
);

const hasOutdoorEnvironment = (place) => (
  place.environmentType === "outdoor" || place.environmentType === "mixed"
);

const calculateUserPreferenceScore = (user, place) => {
  const prefs = {
    ...DEFAULT_USER_PREFERENCES,
    ...(user.preferences || {})
  };

  let weightedSum = 0;
  let totalWeight = 0;

  for (const aspect of SLIDER_ASPECTS) {
    const weight = normalizePreferenceValue(prefs[aspect]) ?? 0.5;
    if (weight <= 0) continue;

    const placeAspectScore = place.aspectScores?.[aspect] ?? 0.5;
    weightedSum += placeAspectScore * weight;
    totalWeight += weight;
  }

  return totalWeight > 0 ? clamp01(weightedSum / totalWeight) : 0.5;
};

const calculateTagPreferenceScore = (user, place, intent) => {
  const preferences = user.preferences || {};
  const tagWeights = {
    ...getPreferenceTagWeights(preferences),
    ...getTaxonomyPreferenceWeights(user)
  };
  const scoringTags = getPlaceScoringTags(place);

  if (scoringTags.length === 0) {
    return { score: 0.5, matchedTags: [] };
  }

  let sum = 0;
  const matchedTags = [];

  for (const tag of scoringTags) {
    const explicitWeight = normalizePreferenceValue(
      tagWeights[tag.key] ?? tagWeights[tag.label]
    );
    const score = explicitWeight ?? getIntentTagScore(tag.key, intent);

    if (explicitWeight !== undefined || score > 0.5) {
      matchedTags.push(tag.label);
    }

    sum += score;
  }

  return {
    score: clamp01(sum / scoringTags.length),
    matchedTags
  };
};

const calculateEnvironmentPreferenceScore = (user = {}, place = {}) => {
  const preferredEnvironment = user.preferredEnvironment;
  if (!preferredEnvironment || preferredEnvironment === "any") {
    return null;
  }

  const environmentType = place.environmentType || "unknown";
  if (environmentType === preferredEnvironment) {
    return 1;
  }

  if (preferredEnvironment === "mixed" && environmentType !== "unknown") {
    return 0.75;
  }

  if (environmentType === "mixed") {
    return 0.75;
  }

  if (environmentType === "unknown") {
    return 0.5;
  }

  return 0.25;
};

const calculatePreferenceComponents = (user, place, intent) => {
  const aspectScore = calculateUserPreferenceScore(user, place);
  const tagScore = calculateTagPreferenceScore(user, place, intent);
  const environmentScore = calculateEnvironmentPreferenceScore(user, place);
  const combinedScore = environmentScore === null
    ? aspectScore * 0.7 + tagScore.score * 0.3
    : aspectScore * 0.6 + tagScore.score * 0.3 + environmentScore * 0.1;

  return {
    aspectScore,
    tagScore: tagScore.score,
    environmentScore,
    matchedTags: tagScore.matchedTags,
    combinedScore: clamp01(combinedScore)
  };
};

const calculateSliderPreferenceScore = (place, sliderPreferences) => {
  const entries = Object.entries(sliderPreferences);
  if (entries.length === 0) return null;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const [aspect, weight] of entries) {
    if (weight <= 0) continue;
    const placeAspectScore = place.aspectScores?.[aspect] ?? 0.5;
    weightedSum += placeAspectScore * weight;
    totalWeight += weight;
  }

  return totalWeight > 0 ? clamp01(weightedSum / totalWeight) : 0.5;
};

const isPlaceOpenNow = (place) => {
  try {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const previousDayOfWeek = (dayOfWeek + 6) % 7;
    const currentTime = now.getHours() * 60 + now.getMinutes();
    const schedules = Array.isArray(place.operatingHours) ? place.operatingHours : [];

    if (schedules.length === 0) return true;

    return schedules.some((schedule) => {
      const scheduleDay = Number(schedule.dayOfWeek);
      const isToday = scheduleDay === dayOfWeek;
      const isYesterday = scheduleDay === previousDayOfWeek;
      if (!isToday && !isYesterday) return false;

      const openTime = Number(schedule.open);
      let closeTime = Number(schedule.close);
      let comparableCurrentTime = currentTime;

      if (!Number.isFinite(openTime) || !Number.isFinite(closeTime)) return false;
      if (closeTime < openTime) closeTime += 24 * 60;

      if (isYesterday) {
        if (closeTime <= 24 * 60) return false;
        comparableCurrentTime += 24 * 60;
      }

      return comparableCurrentTime >= openTime && comparableCurrentTime < closeTime;
    });
  } catch {
    return true;
  }
};

const calculateWeatherPenalty = (place, weather) => {
  let penalty = 0;
  const { rainfall = 0, uvIndex = 5, condition = "clear" } = weather;

  if ((rainfall > 20 || condition === "rainy" || condition === "stormy") && !hasIndoorEnvironment(place)) {
    penalty += 0.3;
  }

  if (uvIndex > 8 && !hasIndoorEnvironment(place) && !place.besideWater) {
    penalty += 0.15;
  }

  if (!isPlaceOpenNow(place)) {
    penalty += 0.4;
  }

  return penalty;
};

const generateReasons = (place, weather, intent, distance, preferenceScore, sliderPreferences) => {
  const reasons = [];
  const { rainfall = 0, uvIndex = 5, condition = "clear" } = weather;

  if (Object.keys(sliderPreferences).length > 0 && preferenceScore > 0.75) {
    reasons.push("Khớp mạnh với các thanh trượt ưu tiên hiện tại");
  } else if (preferenceScore > 0.75) {
    const intentMessages = {
      study: "AI đánh giá: WiFi tốt và không gian yên tĩnh để học",
      dating: "AI đánh giá: Không gian phù hợp cho hẹn hò",
      coffee: "AI đánh giá: Cà phê và dịch vụ được đánh giá cao",
      nightlife: "AI đánh giá: Không gian sôi động phù hợp",
      family: "AI đánh giá: Rộng rãi và dịch vụ tốt cho gia đình"
    };
    if (intentMessages[intent]) reasons.push(intentMessages[intent]);
  }

  if ((rainfall > 20 || condition === "rainy") && hasIndoorEnvironment(place)) {
    reasons.push("Không gian trong nhà phù hợp khi thời tiết xấu");
  }

  if (condition === "clear" && hasOutdoorEnvironment(place)) {
    reasons.push("Thời tiết đẹp, phù hợp khám phá ngoài trời");
  }

  if (uvIndex > 7 && place.besideWater) {
    reasons.push("Gần nước, mát hơn khi UV cao");
  }

  if (distance < 0.5) reasons.push("Rất gần vị trí hiện tại");
  else if (distance < 1.5) reasons.push("Nằm trong khu vực gần bạn");

  if (place.googleRating >= 4.7) {
    reasons.push("Được đánh giá rất cao trên Google");
  }

  return reasons.length > 0 ? reasons : ["Phù hợp với tiêu chí tìm kiếm hiện tại"];
};

const formatRecommendation = ({
  place,
  lat,
  lng,
  weather,
  intent,
  weights,
  sliderPreferences,
  user
}) => {
  const placeCoordinates = getPlaceCoordinates(place);
  const distance = haversineDistance(lat, lng, placeCoordinates.lat, placeCoordinates.lng);
  const preferenceComponents = calculatePreferenceComponents(user, place, intent);
  const userPreferenceScore = preferenceComponents.combinedScore;
  const intentNlpScore = absaService.calculateNLPSimilarity(place.aspectScores || {}, intent);
  const sliderScore = calculateSliderPreferenceScore(place, sliderPreferences);
  const preferenceScore = sliderScore ?? userPreferenceScore * intentNlpScore;
  const ratingScore = (place.googleRating || 0) / 5.0;
  const distanceScore = distanceDecay(distance, SCORING.DISTANCE_DECAY_MAX_KM || 50);
  const penalty = calculateWeatherPenalty(place, weather);
  const normalizedWeights = SCORING.normalizeWeights
    ? SCORING.normalizeWeights(weights)
    : weights;
  const rawScore =
    normalizedWeights.alpha * preferenceScore +
    normalizedWeights.beta * ratingScore +
    normalizedWeights.gamma * distanceScore -
    penalty;
  const finalScore = Math.max(0, Math.min(10, rawScore * 10));

  return {
    ...serializePlace(place, {
      distanceKm: Number(distance.toFixed(2)),
      includeReviews: false,
      includeClassification: false
    }),
    score: Number(finalScore.toFixed(2)),
    matchPercent: Math.round(finalScore * 10),
    openNow: isPlaceOpenNow(place),
    scoringBreakdown: {
      preferenceMode: sliderScore === null ? "intent" : "sliders",
      userPreferenceScore: Number(userPreferenceScore.toFixed(3)),
      aspectPreferenceScore: Number(preferenceComponents.aspectScore.toFixed(3)),
      tagPreferenceScore: Number(preferenceComponents.tagScore.toFixed(3)),
      environmentPreferenceScore: preferenceComponents.environmentScore === null
        ? null
        : Number(preferenceComponents.environmentScore.toFixed(3)),
      matchedTags: preferenceComponents.matchedTags,
      intentNlpScore: Number(intentNlpScore.toFixed(3)),
      sliderPreferenceScore: sliderScore === null ? null : Number(sliderScore.toFixed(3)),
      preferenceWeighted: Number((normalizedWeights.alpha * preferenceScore).toFixed(3)),
      ratingWeighted: Number((normalizedWeights.beta * ratingScore).toFixed(3)),
      distanceWeighted: Number((normalizedWeights.gamma * distanceScore).toFixed(3)),
      penalty: Number(penalty.toFixed(3))
    },
    reasons: generateReasons(place, weather, intent, distance, preferenceScore, sliderPreferences)
  };
};

const getRecommendations = async (lat, lng, weatherContext, options = {}) => {
  const {
    radius = 3,
    limit = 10,
    intent = "coffee",
    user = {},
    preferenceWeights = {},
    filters = {}
  } = options;

  const weights = weatherContext.weights || SCORING.DEFAULT_WEIGHTS;
  const weather = weatherContext.weather || {};
  const condition = weather.condition || "clear";
  const sliderPreferences = normalizeSliderPreferences(preferenceWeights);

  const gHash = geohash.encode(lat, lng, 5);
  const userKey = user._id ? user._id.toString() : "guest";
  const preferenceSignature = buildPreferenceSignature(sliderPreferences);
  const userPreferenceSignature = buildUserPreferenceSignature(user);
  const filterSignature = buildFilterSignature(filters);
  const cacheKey = `recs:${gHash}:${intent}:${condition}:${filterSignature}:${preferenceSignature}:${userPreferenceSignature}:${userKey}`;

  const cachedData = await cacheService.get(cacheKey);
  if (cachedData) {
    return cachedData;
  }

  const places = await geoService.findNearbyPlaces(lat, lng, radius, filters);

  if (!places || places.length === 0) {
    return [];
  }

  const results = places
    .map((place) =>
      formatRecommendation({
        place,
        lat,
        lng,
        weather,
        intent,
        weights,
        sliderPreferences,
        user
      })
    )
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  await cacheService.set(cacheKey, results, 300);
  return results;
};

module.exports = {
  getRecommendations,
  isPlaceOpenNow,
  normalizeSliderPreferences,
  calculateUserPreferenceScore
};
