const Heartbeat = require("../models/heartbeat.model");
const SOS = require("../models/sos.model");
const mongoose = require("mongoose");
const {
  coordinateFallbackAddress,
  reverseGeocodeCoordinates
} = require("../services/geo/reverseGeocode.service");

const HEARTBEAT_INTERVAL_SECONDS = 60;
const MAX_REASONABLE_SPEED_KMH = 160;

const getCurrentUserResponse = (req) => ({ id: req.user._id.toString() });

const isValidCoordinate = (lat, lng) => (
  Number.isFinite(lat) &&
  Number.isFinite(lng) &&
  lat >= -90 &&
  lat <= 90 &&
  lng >= -180 &&
  lng <= 180
);

const parseBoolean = (value) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
};

const parseClientRecordedAt = (value) => {
  if (value === undefined || value === null || value === "") return new Date();

  const recordedAt = new Date(value);
  if (Number.isNaN(recordedAt.getTime())) return null;

  return recordedAt;
};

const serializeHeartbeat = (heartbeat) => ({
  id: heartbeat._id.toString(),
  lat: heartbeat.lat,
  lng: heartbeat.lng,
  location: {
    lat: heartbeat.lat,
    lng: heartbeat.lng
  },
  address: heartbeat.address || "",
  isMoving: heartbeat.isMoving,
  speed: heartbeat.speed,
  accuracy: heartbeat.accuracy,
  riskLevel: heartbeat.riskLevel,
  recordedAt: heartbeat.recordedAt,
  createdAt: heartbeat.createdAt,
  updatedAt: heartbeat.updatedAt
});

const normalizeSpeed = (speed) => (
  speed > MAX_REASONABLE_SPEED_KMH ? 0 : speed
);

const resolveHeartbeatAddress = async (lat, lng) => {
  try {
    const result = await reverseGeocodeCoordinates(lat, lng, { timeout: 4000 });
    return result.formattedAddress || coordinateFallbackAddress(lat, lng);
  } catch (_error) {
    return coordinateFallbackAddress(lat, lng);
  }
};

const sendHeartbeat = async (req, res, next) => {
  try {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    const speed = req.body.speed === undefined ? 0 : Number(req.body.speed);
    const accuracy = req.body.accuracy === undefined ? 0 : Number(req.body.accuracy);
    const isMoving = parseBoolean(req.body.isMoving);
    const recordedAt = parseClientRecordedAt(req.body.clientRecordedAt || req.body.timestamp);

    if (!isValidCoordinate(lat, lng)) {
      return res.status(400).json({
        success: false,
        message: "lat/lng không hợp lệ"
      });
    }

    if (isMoving === null) {
      return res.status(400).json({
        success: false,
        message: "isMoving phải là boolean"
      });
    }

    if (!Number.isFinite(speed) || speed < 0 || !Number.isFinite(accuracy) || accuracy < 0) {
      return res.status(400).json({
        success: false,
        message: "speed và accuracy phải là số >= 0"
      });
    }

    if (!recordedAt) {
      return res.status(400).json({
        success: false,
        message: "clientRecordedAt không hợp lệ"
      });
    }

    const normalizedSpeed = normalizeSpeed(speed);
    const normalizedIsMoving = isMoving && normalizedSpeed > 0;
    const riskLevel = normalizedSpeed > 80 ? "high_speed" : "normal";
    const address = await resolveHeartbeatAddress(lat, lng);
    const heartbeat = await Heartbeat.create({
      user: req.user._id,
      lat,
      lng,
      location: {
        type: "Point",
        coordinates: [lng, lat]
      },
      isMoving: normalizedIsMoving,
      speed: normalizedSpeed,
      accuracy,
      address,
      riskLevel,
      recordedAt
    });

    return res.status(200).json({
      success: true,
      data: {
        message: "Heartbeat received",
        heartbeatId: heartbeat._id.toString(),
        user: getCurrentUserResponse(req),
        location: { lat, lng },
        timestamp: heartbeat.recordedAt,
        serverTime: new Date().toISOString(),
        riskLevel,
        nextHeartbeatInSeconds: HEARTBEAT_INTERVAL_SECONDS,
        heartbeat: serializeHeartbeat(heartbeat)
      }
    });
  } catch (error) {
    next(error);
  }
};

const sendSOS = async (req, res, next) => {
  try {
    const { name, email, phone } = req.user;
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    const emergencyType = req.body.emergencyType || req.body.type;
    const severity = Number(req.body.severity);
    const {
      description = "",
      emergencyContacts = []
    } = req.body;

    if (!isValidCoordinate(lat, lng)) {
      return res.status(400).json({
        success: false,
        message: "lat/lng không hợp lệ"
      });
    }

    if (!emergencyType) {
      return res.status(400).json({
        success: false,
        message: "emergencyType là bắt buộc"
      });
    }

    if (!Number.isInteger(severity) || severity < 1 || severity > 5) {
      return res.status(400).json({
        success: false,
        message: "severity phải nằm trong khoảng 1-5"
      });
    }

    if (typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "description phải là string"
      });
    }

    if (!Array.isArray(emergencyContacts)) {
      return res.status(400).json({
        success: false,
        message: "emergencyContacts phải là array"
      });
    }

    const contactsAreValid = emergencyContacts.every((contact) => (
      contact &&
      typeof contact === "object" &&
      (contact.name === undefined || typeof contact.name === "string") &&
      (contact.phone === undefined || typeof contact.phone === "string")
    ));

    if (!contactsAreValid) {
      return res.status(400).json({
        success: false,
        message: "emergencyContacts chỉ được chứa object { name, phone } dạng string"
      });
    }

    if (!["accident", "medical", "safety", "lost", "other"].includes(emergencyType)) {
      return res.status(400).json({
        success: false,
        message: "emergencyType không hợp lệ"
      });
    }

    const sosRecord = await SOS.create({
      user: req.user._id,
      userName: name,
      userEmail: email,
      userPhone: phone,
      emergencyType,
      severity,
      description,
      location: {
        type: "Point",
        coordinates: [lng, lat]
      },
      status: "active",
      responders: [
        {
          name: "SmartPlace Safety Desk",
          phone: "+84 28 0000 0000",
          status: "notified",
          etaMinutes: severity >= 4 ? 5 : 10
        }
      ],
      emergencyContacts
    });

    sendEmergencyAlert(sosRecord);
    notifyEmergencyContacts(sosRecord);

    return res.status(200).json({
      success: true,
      data: {
        sosId: sosRecord._id.toString(),
        message: "SOS signal received and processed",
        user: getCurrentUserResponse(req),
        location: { lat, lng },
        emergencyType,
        severity,
        status: sosRecord.status,
        timestamp: sosRecord.createdAt,
        contactsNotified: emergencyContacts.length,
        estimatedHelp: severity >= 4 ? "5 minutes" : "10 minutes"
      }
    });
  } catch (error) {
    next(error);
  }
};

const getSOSStatus = async (req, res, next) => {
  try {
    const { sosId } = req.params;
    if (!mongoose.isValidObjectId(sosId)) {
      return res.status(400).json({
        success: false,
        message: "sosId format không hợp lệ"
      });
    }

    const query = req.user.role === "admin"
      ? { _id: sosId }
      : { _id: sosId, user: req.user._id };
    const sosData = await SOS.findOne(query).lean();

    if (!sosData) {
      return res.status(404).json({
        success: false,
        message: "SOS request not found",
        sosId
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...sosData,
        location: {
          lat: sosData.location.coordinates[1],
          lng: sosData.location.coordinates[0]
        }
      }
    });
  } catch (error) {
    next(error);
  }
};

const cancelSOS = async (req, res, next) => {
  try {
    const { sosId } = req.params;
    const { reason } = req.body;

    if (!mongoose.isValidObjectId(sosId)) {
      return res.status(400).json({
        success: false,
        message: "sosId format không hợp lệ"
      });
    }

    const query = req.user.role === "admin"
      ? { _id: sosId }
      : { _id: sosId, user: req.user._id };

    const sosData = await SOS.findOneAndUpdate(
      query,
      {
        status: "cancelled",
        cancelledReason: reason || "No reason provided",
        cancelledAt: new Date()
      },
      { new: true }
    ).lean();

    if (!sosData) {
      return res.status(404).json({
        success: false,
        message: "SOS request not found",
        sosId
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        sosId,
        status: sosData.status,
        reason: sosData.cancelledReason,
        cancelledAt: sosData.cancelledAt,
        message: "SOS request has been cancelled. Thank you for confirming safety."
      }
    });
  } catch (error) {
    next(error);
  }
};

const sendEmergencyAlert = (sosRecord) => {
  const location = sosRecord.location?.coordinates || [];
  console.log("[EMERGENCY DISPATCH]");
  console.log(`- Alert ID: ${sosRecord._id}`);
  console.log(`- User: ${sosRecord.userName || "Unknown"} (${sosRecord.userPhone || "N/A"})`);
  console.log(`- Type: ${sosRecord.emergencyType}`);
  console.log(`- Severity: ${sosRecord.severity}/5`);
  console.log(`- Location: ${location[1]}, ${location[0]}`);
  if (sosRecord.description) {
    console.log(`- Description: ${sosRecord.description}`);
  }
};

const notifyEmergencyContacts = (sosRecord) => {
  if (!Array.isArray(sosRecord.emergencyContacts) || sosRecord.emergencyContacts.length === 0) {
    return;
  }

  console.log("[NOTIFYING EMERGENCY CONTACTS]");
  sosRecord.emergencyContacts.forEach((contact) => {
    console.log(`- Sending SMS to ${contact.name}: ${contact.phone}`);
  });
};

module.exports = {
  sendHeartbeat,
  sendSOS,
  getSOSStatus,
  cancelSOS
};
