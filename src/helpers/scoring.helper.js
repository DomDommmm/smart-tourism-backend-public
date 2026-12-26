/**
 * Scoring Helper
 * 
 * Mock AI scoring engine for place recommendations
 * Design: Easily replaceable with real ML model later
 * 
 * Score Formula (mock):
 * Score = (preferenceMatch × 0.3) + (ratingScore × 0.2) + (popularityScore × 0.2) + (distanceScore × 0.2) + randomFactor × 0.1
 * 
 * Where:
 * - preferenceMatch: How well place matches user preferences (0-1)
 * - ratingScore: Google rating normalized (0-1)
 * - popularityScore: Based on review count and likes (0-1)
 * - distanceScore: Inverse of distance (closer = higher) (0-1)
 * - randomFactor: Small randomness to simulate model uncertainty
 */

/**
 * Calculate preference match score
 * Match place aspect scores and tags with user preferences.
 * 
 * @param {object} place place object
 * @param {object} userPreferences user preferences object
 * @returns {number} score 0-1
 */
const calculatePreferenceMatch = (place, userPreferences = {}) => {
  if (!userPreferences || Object.keys(userPreferences).length === 0) {
    return 0.5; // Default neutral score
  }

  const aspects = ["wifi", "quiet", "spacious", "service", "view", "food_quality", "ambiance"];
  let weightedSum = 0;
  let totalWeight = 0;

  for (const aspect of aspects) {
    const weight = Number(userPreferences[aspect] ?? 0.5);
    if (!Number.isFinite(weight) || weight <= 0) continue;

    weightedSum += (place.aspectScores?.[aspect] ?? 0.5) * Math.min(weight, 1);
    totalWeight += Math.min(weight, 1);
  }

  const aspectScore = totalWeight > 0 ? weightedSum / totalWeight : 0.5;
  const tagWeights = userPreferences.tags || {};
  const tagValues = [place.type, place.tags, place.aiKeywords].flat().filter(Boolean);

  if (tagValues.length === 0) {
    return aspectScore;
  }

  const tagScore = tagValues.reduce((sum, tag) => {
    const key = String(tag).toLowerCase();
    return sum + Number(tagWeights[key] ?? tagWeights[tag] ?? 0.5);
  }, 0) / tagValues.length;

  return aspectScore * 0.7 + tagScore * 0.3;
};

/**
 * Calculate rating score (Google rating normalized)
 * @param {number} rating google rating (0-5)
 * @returns {number} score 0-1
 */
const calculateRatingScore = (rating = 0) => {
  return Math.min(rating / 5, 1); // Normalize to 0-1
};

/**
 * Calculate popularity score
 * Based on review count and base popularity
 * 
 * @param {number} reviewCount number of reviews
 * @param {number} basePopularity base popularity 0-1
 * @returns {number} score 0-1
 */
const calculatePopularityScore = (reviewCount = 0, basePopularity = 0.5) => {
  // Log scale for review count to avoid extreme values
  const reviewScore = Math.min(Math.log(reviewCount + 1) / Math.log(5000), 1);
  return (basePopularity * 0.4 + reviewScore * 0.6);
};

/**
 * Calculate distance score (inverse)
 * Closer distance = higher score
 * 
 * @param {number} distanceKm distance in kilometers
 * @returns {number} score 0-1
 */
const calculateDistanceScore = (distanceKm = 0) => {
  // Inverse exponential decay
  // At 0km: score = 1
  // At 10km: score ≈ 0.67
  // At 50km: score ≈ 0.09
  return Math.exp(-distanceKm / 10);
};

/**
 * Calculate overall recommendation score
 * 
 * @param {object} place place object with distance property
 * @param {object} userPreferences user preferences
 * @returns {object} { score, breakdown }
 */
const calculateScore = (place, userPreferences = {}) => {
  // Calculate component scores
  const preferenceScore = calculatePreferenceMatch(place, userPreferences);
  const ratingScore = calculateRatingScore(place.googleRating);
  const popularityScore = calculatePopularityScore(place.googleReviews, place.popularity);
  const distanceScore = calculateDistanceScore(place.distance);

  // Random factor (±10%)
  const randomFactor = 0.9 + Math.random() * 0.2;

  // Weighted formula
  const score =
    (preferenceScore * 0.3 +
      ratingScore * 0.2 +
      popularityScore * 0.2 +
      distanceScore * 0.2) *
    randomFactor;

  return {
    score: Math.round(score * 100) / 100, // Round to 2 decimals
    breakdown: {
      preference: Math.round(preferenceScore * 100),
      rating: Math.round(ratingScore * 100),
      popularity: Math.round(popularityScore * 100),
      distance: Math.round(distanceScore * 100)
    }
  };
};

/**
 * Score and sort places
 * 
 * @param {array} places array of place objects (must have distance property)
 * @param {object} userPreferences user preferences
 * @returns {array} sorted places with scores
 */
const scoreAndSort = (places, userPreferences = {}) => {
  return places
    .map(place => {
      const { score, breakdown } = calculateScore(place, userPreferences);
      return {
        ...place,
        score,
        scoring: breakdown
      };
    })
    .sort((a, b) => b.score - a.score); // Descending order
};

module.exports = {
  calculatePreferenceMatch,
  calculateRatingScore,
  calculatePopularityScore,
  calculateDistanceScore,
  calculateScore,
  scoreAndSort
};
