const axios = require("axios");
const { withRetry } = require("./retry.service");
const logger = require("../../config/logger");
const cacheService = require("../cache/cache.service");
const geohash = require("ngeohash");

/**
 * Weather Service
 * Fetches real weather data with Retry Logic
 */

const fetchCurrentWeather = async (lat, lng) => {
  const API_KEY = process.env.OPENWEATHER_API_KEY;
  const gHash = geohash.encode(Number(lat), Number(lng), 5);
  const cacheKey = `weather_data:${gHash}`;

  // 1. Try to read cached weather data from Redis first
  try {
    const cachedWeather = await cacheService.get(cacheKey);
    if (cachedWeather) {
      logger.info(`🌤️ [Cache Hit] Weather for geohash=${gHash}: ${cachedWeather.condition}`);
      return cachedWeather;
    }
  } catch (err) {
    logger.warn(`Failed to read weather from cache: ${err.message}`);
  }

  // 2. Fetch action (real API call if API key exists, otherwise fallback/simulation)
  const fetchAction = async () => {
    if (API_KEY && API_KEY !== "your_openweather_api_key_here" && !API_KEY.startsWith("your_")) {
      logger.info(`Calling Real OpenWeather API for [${lat}, ${lng}]`);
      const response = await axios.get(
        `https://api.openweathermap.org/data/2.5/weather?lat=${lat}&lon=${lng}&appid=${API_KEY}&units=metric`
      );

      const data = response.data;
      const temp = data.main?.temp ?? 25;
      const humidity = data.main?.humidity ?? 50;
      const weatherMain = (data.weather?.[0]?.main || "Clear").toLowerCase();

      let condition = "clear";
      if (weatherMain.includes("rain") || weatherMain.includes("drizzle")) {
        condition = "rainy";
      } else if (weatherMain.includes("storm") || weatherMain.includes("thunderstorm")) {
        condition = "stormy";
      }

      const rainfall = data.rain?.["1h"] || data.rain?.["3h"] || (condition === "rainy" ? 5 : 0);
      const uvIndex = condition === "clear" ? (temp > 30 ? 8 : 5) : 2;

      return {
        temperature: temp,
        humidity,
        rainfall,
        uvIndex,
        condition,
        isRealData: true
      };
    } else {
      // Simulation mode
      logger.info(`Simulating Weather API for [${lat}, ${lng}]`);

      // Randomly fail 30% of time to demonstrate retry logic
      if (Math.random() < 0.3) {
        throw new Error("Network Timeout / API Rate Limit");
      }

      const conditions = ["clear", "rainy", "stormy"];
      const randomCondition = conditions[Math.floor(Math.random() * conditions.length)];

      return {
        temperature: parseFloat((28 + Math.random() * 5).toFixed(1)),
        humidity: 70,
        rainfall: randomCondition === "clear" ? 0 : parseFloat((Math.random() * 30).toFixed(1)),
        uvIndex: randomCondition === "clear" ? parseFloat((5 + Math.random() * 4).toFixed(1)) : parseFloat((1 + Math.random() * 2).toFixed(1)),
        condition: randomCondition,
        isSimulated: true
      };
    }
  };

  try {
    const weatherData = await withRetry(fetchAction, {
      maxRetries: 3,
      baseDelay: 500,
      onRetry: (err, attempt) => logger.warn(`Weather API Retry #${attempt}: ${err.message}`)
    });

    // Cache the resolved weather for 10 minutes (600 seconds)
    try {
      await cacheService.set(cacheKey, weatherData, 600);
    } catch (cacheErr) {
      logger.warn(`Failed to write weather to cache: ${cacheErr.message}`);
    }

    return weatherData;
  } catch (error) {
    logger.error(`Weather Service Error after retries: ${error.message}`);

    // Final fallback data
    return {
      temperature: 25,
      humidity: 50,
      rainfall: 0,
      uvIndex: 5,
      condition: "clear",
      isFallback: true
    };
  }
};

module.exports = {
  fetchCurrentWeather
};
