/**
 * Geo Utilities - Haversine Formula
 * Tính khoảng cách giữa hai điểm tọa độ trên Trái đất
 */

const EARTH_RADIUS_KM = 6371; // Bán kính Trái đất (km)

/**
 * Convert degrees to radians
 */
const toRadians = (degrees) => {
  return (degrees * Math.PI) / 180;
};

/**
 * Calculate distance between two coordinates using Haversine formula
 *
 * Formula:
 * a = sin²(Δlat/2) + cos(lat1) * cos(lat2) * sin²(Δlon/2)
 * c = 2 * atan2(√a, √(1−a))
 * d = R * c
 *
 * Where:
 * - lat, lon are in radians
 * - R is Earth's radius (6371 km)
 * - d is the distance
 *
 * @param {number} lat1 - Latitude of first point (degrees)
 * @param {number} lon1 - Longitude of first point (degrees)
 * @param {number} lat2 - Latitude of second point (degrees)
 * @param {number} lon2 - Longitude of second point (degrees)
 * @returns {number} Distance in kilometers
 */
const haversineDistance = (lat1, lon1, lat2, lon2) => {
  try {
    // Convert to radians
    const φ1 = toRadians(lat1);
    const φ2 = toRadians(lat2);
    const Δφ = toRadians(lat2 - lat1);
    const Δλ = toRadians(lon2 - lon1);

    // Haversine formula
    const a =
      Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
      Math.cos(φ1) *
        Math.cos(φ2) *
        Math.sin(Δλ / 2) *
        Math.sin(Δλ / 2);

    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    const distance = EARTH_RADIUS_KM * c;

    return parseFloat(distance.toFixed(2)); // Round to 2 decimal places
  } catch (error) {
    console.error("Error calculating Haversine distance:", error);
    throw new Error("Invalid coordinates provided");
  }
};

/**
 * Calculate distance decay function
 * Returns a score between 0 and 1 based on distance
 * Closer places get higher scores
 *
 * Formula: decay = 1 / (1 + (distance / max_distance)^2)
 * At distance=0: score=1.0 (100%)
 * At distance=maxDistance: score=0.5 (50%)
 *
 * @param {number} distance - Distance in kilometers
 * @param {number} maxDistance - Maximum reference distance (default: 50 km)
 * @returns {number} Decay score (0-1)
 */
const distanceDecay = (distance, maxDistance = 50) => {
  if (distance <= 0) return 1.0;

  // Use consistent formula throughout
  // Formula: 1 / (1 + (distance / maxDistance)^2)
  const ratio = distance / maxDistance;
  const decayScore = 1 / (1 + Math.pow(ratio, 2));

  return parseFloat(decayScore.toFixed(3));
};

/**
 * Check if point is within radius
 *
 * @param {number} lat1 - Reference latitude
 * @param {number} lon1 - Reference longitude
 * @param {number} lat2 - Point latitude
 * @param {number} lon2 - Point longitude
 * @param {number} radiusKm - Search radius in kilometers
 * @returns {boolean} True if point is within radius
 */
const isWithinRadius = (lat1, lon1, lat2, lon2, radiusKm) => {
  const distance = haversineDistance(lat1, lon1, lat2, lon2);
  return distance <= radiusKm;
};

/**
 * Calculate bearing between two points
 * Useful for direction information
 *
 * @param {number} lat1 - Starting latitude
 * @param {number} lon1 - Starting longitude
 * @param {number} lat2 - Ending latitude
 * @param {number} lon2 - Ending longitude
 * @returns {number} Bearing in degrees (0-360)
 */
const calculateBearing = (lat1, lon1, lat2, lon2) => {
  const φ1 = toRadians(lat1);
  const φ2 = toRadians(lat2);
  const Δλ = toRadians(lon2 - lon1);

  const y = Math.sin(Δλ) * Math.cos(φ2);
  const x = Math.cos(φ1) * Math.sin(φ2) - Math.sin(φ1) * Math.cos(φ2) * Math.cos(Δλ);

  const bearingRad = Math.atan2(y, x);
  const bearing = ((bearingRad * 180) / Math.PI + 360) % 360;

  return parseFloat(bearing.toFixed(2));
};

module.exports = {
  haversineDistance,
  distanceDecay,
  isWithinRadius,
  calculateBearing,
  EARTH_RADIUS_KM,
  toRadians
};
