/**
 * Application Configuration Constants
 * These parameters tune the recommendation algorithm
 * Easy to adjust for demo or A/B testing
 */

// SCORING WEIGHTS - adjust to change how recommendations work
const SCORING = {
  // alpha = preference, beta = Google rating, gamma = distance.
  // Named keys are accepted by normalizeWeights for clearer call sites.
  DEFAULT_WEIGHTS: {
    alpha: 0.3,
    beta: 0.3,
    gamma: 0.4,
    preference: 0.3,
    rating: 0.3,
    distance: 0.4
  },

  // Weather adjusts how strongly user fit, rating and distance affect ranking.
  WEATHER_WEIGHTS: {
    stormy: { preference: 0.25, rating: 0.15, distance: 0.6 },
    rainy: { preference: 0.3, rating: 0.2, distance: 0.5 },
    highUV: { preference: 0.35, rating: 0.25, distance: 0.4 },
    clear: { preference: 0.45, rating: 0.35, distance: 0.2 }
  },

  normalizeWeights: (weights = {}) => {
    const preference = Number(weights.preference ?? weights.alpha ?? 0.3);
    const rating = Number(weights.rating ?? weights.beta ?? 0.3);
    const distance = Number(weights.distance ?? weights.gamma ?? 0.4);
    const total = preference + rating + distance;

    if (!Number.isFinite(total) || total <= 0) {
      return { alpha: 0.3, beta: 0.3, gamma: 0.4, preference: 0.3, rating: 0.3, distance: 0.4 };
    }

    const normalized = {
      preference: preference / total,
      rating: rating / total,
      distance: distance / total
    };

    return {
      ...normalized,
      alpha: normalized.preference,
      beta: normalized.rating,
      gamma: normalized.distance
    };
  },

  // NLP similarity (mock value - in production would use real NLP model)
  NLP_SIMILARITY_MOCK: 0.7,

  // Distance decay parameters
  DISTANCE_DECAY_MAX_KM: 50,

  // Hard filtering thresholds
  MIN_RATING: 3.5,
  MIN_SCORE_THRESHOLD: 3,  // Only show places with score >= 3/10

  // Weather thresholds
  RAINY_THRESHOLD_MM: 20,
  STORMY_RAINFALL_MM: 30,
  HIGH_UV_INDEX: 8,

  // Operating hours penalty
  LIMITED_HOURS_THRESHOLD_MIN: 480,  // 8 hours
  LIMITED_HOURS_PENALTY: 0.1
};

// PAGINATION & LIMITS
const PAGINATION = {
  DEFAULT_RADIUS_KM: 5,
  MAX_RADIUS_KM: 50,
  DEFAULT_LIMIT: 10,
  MAX_LIMIT: 100
};

// RATE LIMITING
const RATE_LIMITS = {
  RECOMMENDATION: { windowMs: 15 * 60 * 1000, max: 20 },
  AUTH: { windowMs: 15 * 60 * 1000, max: 5 },
  HEARTBEAT: { windowMs: 60 * 1000, max: 100 }
};

module.exports = {
  SCORING,
  PAGINATION,
  RATE_LIMITS
};
