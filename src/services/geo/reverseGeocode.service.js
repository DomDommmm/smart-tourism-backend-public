const axios = require("axios");

const NOMINATIM_REVERSE_URL = "https://nominatim.openstreetmap.org/reverse";
const USER_AGENT = "SmartTourism/1.0 (development contact: local-workspace)";

const validateCoordinates = ({ lat, lng }) => {
  const errors = [];
  const latitude = Number(lat);
  const longitude = Number(lng);

  if (
    lat === undefined ||
    String(lat).trim() === "" ||
    Number.isNaN(latitude) ||
    latitude < -90 ||
    latitude > 90
  ) {
    errors.push("lat must be a number between -90 and 90");
  }

  if (
    lng === undefined ||
    String(lng).trim() === "" ||
    Number.isNaN(longitude) ||
    longitude < -180 ||
    longitude > 180
  ) {
    errors.push("lng must be a number between -180 and 180");
  }

  return {
    isValid: errors.length === 0,
    errors,
    latitude,
    longitude
  };
};

const compactAddress = (address = {}) => {
  const street = address.road || address.pedestrian || address.footway || address.neighbourhood;
  const ward = address.suburb || address.quarter || address.city_district || address.town;
  const district = address.district || address.county || address.municipality;
  const city = address.city || address.state || address.province;

  return [street, ward, district, city]
    .filter(Boolean)
    .filter((part, index, parts) => parts.indexOf(part) === index)
    .join(", ");
};

const reverseGeocodeCoordinates = async (lat, lng, options = {}) => {
  const response = await axios.get(NOMINATIM_REVERSE_URL, {
    params: {
      format: "jsonv2",
      lat,
      lon: lng,
      zoom: 18,
      addressdetails: 1,
      "accept-language": "vi,en"
    },
    headers: {
      "User-Agent": options.userAgent || USER_AGENT
    },
    timeout: options.timeout || 6000
  });

  const data = response.data || {};
  const formattedAddress = compactAddress(data.address) || data.display_name || "Address unavailable";

  return {
    formattedAddress,
    displayName: data.display_name || formattedAddress,
    address: data.address || {},
    provider: "nominatim"
  };
};

const coordinateFallbackAddress = (lat, lng) => `${Number(lat).toFixed(5)}, ${Number(lng).toFixed(5)}`;

module.exports = {
  validateCoordinates,
  compactAddress,
  reverseGeocodeCoordinates,
  coordinateFallbackAddress
};
