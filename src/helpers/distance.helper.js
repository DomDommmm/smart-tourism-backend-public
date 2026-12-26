/**
 * Distance Helper
 * Calculate distance between two coordinates using Haversine formula
 */

/**
 * Haversine formula to calculate distance between two points
 * Reference: https://en.wikipedia.org/wiki/Haversine_formula
 * 
 * @param {number} lat1 latitude of point 1 (decimal degrees)
 * @param {number} lon1 longitude of point 1 (decimal degrees)
 * @param {number} lat2 latitude of point 2 (decimal degrees)
 * @param {number} lon2 longitude of point 2 (decimal degrees)
 * @returns {number} distance in kilometers
 */
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Earth's radius in kilometers

  // Convert to radians
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  const distance = R * c;

  return Math.round(distance * 100) / 100; // Round to 2 decimals
};

const getPlaceCoordinates = (place) => {
  const [lng, lat] = place.location?.coordinates || [];
  return {
    lat,
    lng
  };
};

/**
 * Filter places by distance from user location
 * @param {array} places array of place objects
 * @param {number} userLat user latitude
 * @param {number} userLng user longitude
 * @param {number} radiusKm radius in kilometers
 * @returns {array} places within radius with distance calculated
 */
const filterByDistance = (places, userLat, userLng, radiusKm = 50) => {
  return places
    .map((place) => {
      const coordinates = getPlaceCoordinates(place);
      return {
        ...place,
        distance: calculateDistance(userLat, userLng, coordinates.lat, coordinates.lng)
      };
    })
    .filter((place) => Number.isFinite(place.distance) && place.distance <= radiusKm)
    .sort((a, b) => a.distance - b.distance);
};

module.exports = {
  calculateDistance,
  getPlaceCoordinates,
  filterByDistance
};
