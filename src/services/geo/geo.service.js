const Place = require("../../models/place.model");

/**
 * Geo Service
 * Handles geospatial queries and distance calculations
 */

/**
 * Find places within a radius using MongoDB 2dsphere index
 */
const findNearbyPlaces = async (lat, lng, radiusKm, filters = {}) => {
  try {
    const radiusInMeters = radiusKm * 1000;
    const typeFilters = Array.isArray(filters.types) ? filters.types.filter(Boolean) : [];
    const attributeFilters = Array.isArray(filters.attributes) ? filters.attributes.filter(Boolean) : [];

    const query = {
      location: {
        $nearSphere: {
          $geometry: {
            type: "Point",
            coordinates: [lng, lat] // [longitude, latitude]
          },
          $maxDistance: radiusInMeters
        }
      }
    };

    if (typeFilters.length > 0) {
      query.type = { $in: typeFilters };
    }

    if (attributeFilters.length > 0) {
      query.attributes = { $all: attributeFilters };
    }

    const places = await Place.find(query);

    return places;
  } catch (error) {
    console.error("Error finding nearby places:", error);
    throw error;
  }
};

module.exports = {
  findNearbyPlaces
};
