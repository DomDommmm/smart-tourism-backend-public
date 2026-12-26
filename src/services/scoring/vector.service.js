/**
 * Vector Math Service
 * Handles dot products and vector similarity
 */

const calculateDotProduct = (vecA, vecB) => {
  if (vecA.length !== vecB.length) return 0;
  return vecA.reduce((sum, val, i) => sum + val * vecB[i], 0);
};

const calculateCosineSimilarity = (vecA, vecB) => {
  const dot = calculateDotProduct(vecA, vecB);
  const magA = Math.sqrt(vecA.reduce((s, v) => s + v * v, 0));
  const magB = Math.sqrt(vecB.reduce((s, v) => s + v * v, 0));
  if (magA === 0 || magB === 0) return 0;
  return dot / (magA * magB);
};

module.exports = {
  calculateDotProduct,
  calculateCosineSimilarity
};
