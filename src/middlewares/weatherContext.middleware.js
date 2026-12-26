const weatherService = require("../services/weather/weather.service");
const { adjustWeightsForWeather } = require("../services/weather/weatherContext.service");
const cacheService = require("../services/cache/cache.service");
const geohash = require("ngeohash");
const logger = require("../config/logger");
const { SCORING } = require("../utils/constants");

const isValidCoordinate = (lat, lng) => (
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180
);

/**
 * Weather Context Middleware v2.0
 * ──────────────────────────────────
 * 1. Fetch weather data (với retry logic)
 * 2. Điều chỉnh trọng số (α,β,γ) theo điều kiện thời tiết
 * 3. Geo-hash Cache Invalidation:
 *    Nếu weather condition thay đổi mạnh → xóa cache khu vực đó
 *    để lần sau tính lại điểm theo điều kiện thời tiết mới
 */
const weatherContextMiddleware = async (req, res, next) => {
  try {
    const { lat, lng } = req.query;
    const numericLat = Number(lat);
    const numericLng = Number(lng);

    if (!isValidCoordinate(numericLat, numericLng)) {
      return res.status(400).json({
        success: false,
        message: "lat/lng không hợp lệ"
      });
    }

    // ── Fetch weather (retry logic built into service) ─────────────────────
    const weatherData = await weatherService.fetchCurrentWeather(numericLat, numericLng);

    // ── Điều chỉnh trọng số theo thời tiết ─────────────────────────────────
    const weights = adjustWeightsForWeather(weatherData);

    // ── GEO-HASH CACHE INVALIDATION ─────────────────────────────────────────
    // Kiểm tra xem weather condition khu vực này đã thay đổi chưa
    const gHash = geohash.encode(numericLat, numericLng, 5);
    const weatherCacheKey = `weather_condition:${gHash}`;

    const previousCondition = await cacheService.get(weatherCacheKey);
    const currentCondition = weatherData.condition;

    if (previousCondition && previousCondition !== currentCondition) {
      // Weather thay đổi! Invalidate tất cả recommendations cache trong khu vực này
      const deletedCount = await cacheService.deletePattern(`recs:${gHash}:*`);
      logger.warn(
        `🌦️ [Cache Invalidate] geohash=${gHash} condition: ${previousCondition}→${currentCondition}, cleared ${deletedCount} cache entries`
      );
    }

    // Lưu condition mới (TTL 10 phút)
    await cacheService.set(weatherCacheKey, currentCondition, 600);

    // ── Attach context vào request ──────────────────────────────────────────
    req.weatherContext = {
      lat: numericLat,
      lng: numericLng,
      geohash: gHash,
      weather: weatherData,
      weights,
      timestamp: new Date()
    };

    logger.info(
      `🌤️ Weather [${lat},${lng}]: ${currentCondition} | preference=${weights.preference.toFixed(2)} rating=${weights.rating.toFixed(2)} distance=${weights.distance.toFixed(2)}`
    );

    next();
  } catch (error) {
    logger.error(`Weather Middleware Error: ${error.message}`);
    // Graceful fallback — tiếp tục với điều kiện mặc định
    req.weatherContext = {
      lat: Number(req.query.lat),
      lng: Number(req.query.lng),
      weather: { temperature: 25, humidity: 50, rainfall: 0, uvIndex: 5, condition: "clear", isFallback: true },
      weights: SCORING.normalizeWeights({ preference: 0.45, rating: 0.35, distance: 0.2 }),
      timestamp: new Date()
    };
    next();
  }
};

module.exports = weatherContextMiddleware;
