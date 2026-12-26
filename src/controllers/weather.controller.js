const responseHelper = require("../helpers/response.helper");
const weatherService = require("../services/weather/weather.service");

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

const getCurrentWeather = async (req, res, next) => {
  try {
    const validation = validateCoordinates(req.query);

    if (!validation.isValid) {
      return res.status(400).json(responseHelper.error(validation.errors.join("; ")));
    }

    const weather = await weatherService.fetchCurrentWeather(
      validation.latitude,
      validation.longitude
    );

    return res.status(200).json(
      responseHelper.success("Current weather", weather, {
        location: {
          lat: validation.latitude,
          lng: validation.longitude
        }
      })
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getCurrentWeather
};
