/**
 * Normalization Utilities
 */

const minMaxNormalize = (value, min, max) => {
  if (max === min) return 0.5;
  return (value - min) / (max - min);
};

const vectorNormalize = (vector) => {
  const magnitude = Math.sqrt(vector.reduce((sum, val) => sum + val * val, 0));
  if (magnitude === 0) return vector.map(() => 0);
  return vector.map(val => val / magnitude);
};

module.exports = {
  minMaxNormalize,
  vectorNormalize
};
