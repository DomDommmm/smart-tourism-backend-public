const getPlaceCoordinates = (place = {}) => {
  const [lng, lat] = place.location?.coordinates || [];
  return {
    lat,
    lng,
    coordinates: Array.isArray(place.location?.coordinates)
      ? place.location.coordinates
      : []
  };
};

const normalizeTypes = (type) => {
  if (Array.isArray(type)) return type.filter(Boolean);
  return type ? [type] : [];
};

const serializePlace = (place = {}, options = {}) => {
  const {
    distanceKm = null,
    includeReviews = false,
    includeClassification = false
  } = options;
  const coordinates = getPlaceCoordinates(place);
  const aspectScores = place.aspectScores || {};

  return {
    id: place._id?.toString?.() || place.id,
    googlePlaceId: place.googlePlaceId,
    name: place.name,
    type: normalizeTypes(place.type),
    attributes: Array.isArray(place.attributes) ? place.attributes : [],
    address: place.address || "",
    location: {
      type: place.location?.type || "Point",
      coordinates: coordinates.coordinates,
      lat: coordinates.lat,
      lng: coordinates.lng,
      ...(distanceKm !== null && distanceKm !== undefined && { distanceKm })
    },
    operatingHours: Array.isArray(place.operatingHours) ? place.operatingHours : [],
    googleRating: place.googleRating || 0,
    googleReviews: place.googleReviews || 0,
    environmentType: place.environmentType || "unknown",
    ...(includeClassification && {
      environmentClassification: place.environmentClassification || {}
    }),
    besideWater: Boolean(place.besideWater),
    description: place.description || "",
    aiSummary: place.aiSummary || "",
    aiKeywords: place.aiKeywords || [],
    imageUrl: place.imageUrl || "",
    tags: place.tags || [],
    aspectScores,
    aspects: aspectScores,
    processingStatus: place.processingStatus,
    createdAt: place.createdAt,
    updatedAt: place.updatedAt,
    ...(includeReviews && { reviews: place.reviews || [] })
  };
};

module.exports = {
  getPlaceCoordinates,
  serializePlace
};
