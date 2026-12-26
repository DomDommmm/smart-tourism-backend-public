/**
 * Scoring Engine Service
 * Orchestrates multiple scoring factors
 */

const vectorService = require("./vector.service");
const { SCORING } = require("../../utils/constants");

const calculateTotalScore = (context) => {
  const {
    userPrefScore,
    nlpScore,
    googleRatingScore,
    distanceDecayScore,
    weights,
    penalty = 0
  } = context;

  const { alpha, beta, gamma } = SCORING.normalizeWeights
    ? SCORING.normalizeWeights(weights)
    : (weights || SCORING.DEFAULT_WEIGHTS);

  // alpha = preference, beta = Google rating, gamma = distance.
  // Formula: Score = α * (U_pref * P_nlp) + β * R_google + γ * distanceDecay - penalty
  const rawScore = 
    alpha * (userPrefScore * nlpScore) + 
    beta * googleRatingScore + 
    gamma * distanceDecayScore - 
    penalty;

  return Math.max(0, Math.min(10, rawScore * 10));
};

module.exports = {
  calculateTotalScore
};
