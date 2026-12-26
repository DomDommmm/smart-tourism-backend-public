const responseHelper = require("../helpers/response.helper");
const {
  reverseGeocodeCoordinates,
  validateCoordinates
} = require("../services/geo/reverseGeocode.service");

const reverseGeocode = async (req, res, next) => {
  try {
    const validation = validateCoordinates(req.query);

    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const result = await reverseGeocodeCoordinates(validation.latitude, validation.longitude);

    return res.status(200).json(
      responseHelper.success("Reverse geocode result", {
        formattedAddress: result.formattedAddress,
        displayName: result.displayName,
        address: result.address
      }, {
        provider: result.provider,
        location: {
          lat: validation.latitude,
          lng: validation.longitude
        }
      })
    );
  } catch (error) {
    if (error.response?.status === 429) {
      return res.status(429).json(responseHelper.error("Reverse geocoding is temporarily rate limited"));
    }

    next(error);
  }
};

module.exports = {
  reverseGeocode
};
