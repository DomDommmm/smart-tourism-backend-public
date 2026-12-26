const Heartbeat = require("../models/heartbeat.model");
const {
  coordinateFallbackAddress,
  reverseGeocodeCoordinates
} = require("../services/geo/reverseGeocode.service");

const MAX_REASONABLE_SPEED_KMH = 160;

const getCurrentUserResponse = (req) => ({ id: req.user._id.toString() });

const normalizeHeartbeat = (heartbeat) => {
  const speed = Number(heartbeat.speed || 0);
  if (speed <= MAX_REASONABLE_SPEED_KMH) return heartbeat;

  return {
    ...heartbeat,
    speed: 0,
    isMoving: false,
    riskLevel: "normal"
  };
};

const resolveHeartbeatAddress = async (lat, lng) => {
  try {
    const result = await reverseGeocodeCoordinates(lat, lng, { timeout: 4000 });
    return result.formattedAddress || coordinateFallbackAddress(lat, lng);
  } catch (_error) {
    return coordinateFallbackAddress(lat, lng);
  }
};

const parsePagination = (query) => {
  const rawLimit = query.limit ?? "50";
  const rawOffset = query.offset ?? "0";
  const limit = Number(rawLimit);
  const offset = Number(rawOffset);

  if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
    return { error: "limit must be an integer between 1 and 100" };
  }

  if (!Number.isInteger(offset) || offset < 0) {
    return { error: "offset must be an integer greater than or equal to 0" };
  }

  return { limit, offset };
};

const getHeartbeatStats = async (req, res, next) => {
  try {
    const user = req.user._id;
    const userHeartbeats = await Heartbeat.find({ user })
      .sort({ recordedAt: 1 })
      .lean();

    if (userHeartbeats.length === 0) {
      return res.status(200).json({
        success: true,
        data: {
          user: getCurrentUserResponse(req),
          totalHeartbeats: 0,
          lastHeartbeat: null,
          stats: {
            averageSpeed: 0,
            maxSpeed: 0,
            minSpeed: 0,
            movingCount: 0,
            stationaryCount: 0,
            movingPercentage: "0%"
          },
          message: "No heartbeat data available"
        }
      });
    }

    const normalizedHeartbeats = userHeartbeats.map(normalizeHeartbeat);
    const movingHeartbeats = normalizedHeartbeats.filter((heartbeat) => heartbeat.isMoving);
    const speeds = movingHeartbeats.map((heartbeat) => heartbeat.speed || 0);
    const totalSpeed = speeds.reduce((sum, speed) => sum + speed, 0);
    const movingCount = movingHeartbeats.length;
    const stationaryCount = userHeartbeats.length - movingCount;
    const averageSpeed = movingCount > 0 ? totalSpeed / movingCount : 0;

    return res.status(200).json({
      success: true,
      data: {
        user: getCurrentUserResponse(req),
        totalHeartbeats: normalizedHeartbeats.length,
        lastHeartbeat: normalizedHeartbeats[normalizedHeartbeats.length - 1],
        stats: {
          averageSpeed: Number(averageSpeed.toFixed(2)),
          maxSpeed: speeds.length > 0 ? Math.max(...speeds) : 0,
          minSpeed: speeds.length > 0 ? Math.min(...speeds) : 0,
          movingCount,
          stationaryCount,
          movingPercentage: `${((movingCount / normalizedHeartbeats.length) * 100).toFixed(2)}%`
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

const getHeartbeatHistory = async (req, res, next) => {
  try {
    const user = req.user._id;
    const pagination = parsePagination(req.query);
    if (pagination.error) {
      return res.status(400).json({
        success: false,
        message: pagination.error
      });
    }

    const { limit, offset } = pagination;
    const totalRecords = await Heartbeat.countDocuments({ user });
    const history = await Heartbeat.find({ user })
      .sort({ recordedAt: -1 })
      .skip(offset)
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      data: {
        user: getCurrentUserResponse(req),
        pagination: {
          limit,
          offset,
          totalRecords,
          hasMore: offset + limit < totalRecords
        },
        history: history.map(normalizeHeartbeat)
      }
    });
  } catch (error) {
    next(error);
  }
};

const clearHeartbeatHistory = async (req, res, next) => {
  try {
    const user = req.user._id;
    const result = await Heartbeat.deleteMany({ user });

    return res.status(200).json({
      success: true,
      message: "Heartbeat history cleared successfully",
      data: {
        user: getCurrentUserResponse(req),
        deletedRecords: result.deletedCount || 0
      }
    });
  } catch (error) {
    next(error);
  }
};

const recordHeartbeat = async (user, heartbeatData) => {
  const address = heartbeatData.address || await resolveHeartbeatAddress(heartbeatData.lat, heartbeatData.lng);

  return Heartbeat.create({
    user,
    lat: heartbeatData.lat,
    lng: heartbeatData.lng,
    location: {
      type: "Point",
      coordinates: [heartbeatData.lng, heartbeatData.lat]
    },
    isMoving: heartbeatData.isMoving,
    speed: heartbeatData.speed || 0,
    accuracy: heartbeatData.accuracy || 0,
    address,
    riskLevel: heartbeatData.riskLevel || "normal",
    recordedAt: heartbeatData.timestamp ? new Date(heartbeatData.timestamp) : new Date()
  });
};

module.exports = {
  getHeartbeatStats,
  getHeartbeatHistory,
  clearHeartbeatHistory,
  recordHeartbeat
};
