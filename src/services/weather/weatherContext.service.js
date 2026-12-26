/**
 * Weather Context Service
 * Determines how weather affects recommendation weights
 * Keeps business logic separate from HTTP middleware
 */

const { SCORING } = require("../../utils/constants");

/**
 * Adjust recommendation weights based on weather conditions
 * @param {Object} weatherData - Current weather { condition, rainfall, uvIndex, ... }
 * @returns {Object} Adjusted weights normalized to sum ~1.0.
 * alpha/preference = user fit, beta/rating = Google rating, gamma/distance = proximity.
 *
 * Logic:
 * - Stormy/Heavy rain → prioritize closer/sheltered options via distance weight and penalties.
 * - Rainy → mild proximity preference plus shelter penalty.
 * - High UV → prefer closer/shaded/indoor through distance weight and penalties.
 * - Clear → allow preference and rating to carry more of the ranking.
 */
const adjustWeightsForWeather = (weatherData) => {
  const { condition, rainfall, uvIndex } = weatherData;

  let weights = { ...SCORING.DEFAULT_WEIGHTS };

  // Stormy weather: prioritize indoor places
  if (condition === "stormy" || rainfall > SCORING.STORMY_RAINFALL_MM) {
    weights = SCORING.WEATHER_WEIGHTS.stormy;
  }
  // Rainy weather: prefer shelter but less extreme than stormy
  else if (condition === "rainy" || rainfall > SCORING.RAINY_THRESHOLD_MM) {
    weights = SCORING.WEATHER_WEIGHTS.rainy;
  }
  // High UV: prefer shade/indoor
  else if (uvIndex > SCORING.HIGH_UV_INDEX) {
    weights = SCORING.WEATHER_WEIGHTS.highUV;
  }
  // Clear weather: prefer outdoor
  else if (condition === "clear") {
    weights = SCORING.WEATHER_WEIGHTS.clear;
  }

  return SCORING.normalizeWeights(weights);
};

module.exports = {
  adjustWeightsForWeather
};
