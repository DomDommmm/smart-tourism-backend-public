/**
 * ⚠️ WARNING: SEED DATABASE SCRIPT
 * 
 * Script này dùng để nạp dữ liệu địa điểm du lịch mẫu từ file places.json vào database.
 * 
 * Hướng dẫn chạy:
 *   Chạy thủ công bằng lệnh: `npm run seed` hoặc `node seed.js`
 */

require("dotenv").config();
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const Place = require("./src/models/place.model");
const absaService = require("./src/services/ai/absa.service");
const placeClassificationService = require("./src/services/classification/placeClassification.service");
const { PLACE_TYPE_ENUM, PLACE_ATTRIBUTE_ENUM } = require("./src/utils/placeTaxonomy");

const MONGO_URI = process.env.MONGO_URI || "mongodb://localhost:27017/cars";
const PLACE_TYPE_SET = new Set(PLACE_TYPE_ENUM);
const PLACE_ATTRIBUTE_SET = new Set(PLACE_ATTRIBUTE_ENUM);
const DEFAULT_OPERATING_HOURS = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek,
  open: 480,
  close: 1320
}));

const LEGACY_TYPE_MAP = {
  food: "restaurant",
  workspace: "cafe",
  cultural: "museum",
  nightlife: "bar",
  nature: "park",
  shopping: "shopping"
};

const timeToMinutes = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;

  const match = String(value || "").trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return null;

  return Number(match[1]) * 60 + Number(match[2]);
};

const normalizeOperatingHours = (operatingHours) => {
  if (Array.isArray(operatingHours)) {
    const normalizedHours = operatingHours
      .map((hours) => ({
        dayOfWeek: Number(hours.dayOfWeek),
        open: timeToMinutes(hours.open),
        close: timeToMinutes(hours.close)
      }))
      .filter((hours) => (
        Number.isInteger(hours.dayOfWeek) &&
        hours.dayOfWeek >= 0 &&
        hours.dayOfWeek <= 6 &&
        Number.isFinite(hours.open) &&
        Number.isFinite(hours.close)
      ));

    return normalizedHours.length > 0 ? normalizedHours : DEFAULT_OPERATING_HOURS;
  }

  if (operatingHours?.open && operatingHours?.close) {
    const open = timeToMinutes(operatingHours.open);
    const close = timeToMinutes(operatingHours.close);

    if (Number.isFinite(open) && Number.isFinite(close)) {
      return Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, open, close }));
    }
  }

  return DEFAULT_OPERATING_HOURS;
};

const getCoordinates = (place) => {
  if (Array.isArray(place.location?.coordinates) && place.location.coordinates.length === 2) {
    return place.location.coordinates;
  }

  return [place.longitude, place.latitude];
};

const buildFallbackGooglePlaceId = (place) => {
  const [lng, lat] = getCoordinates(place);
  const source = [
    place.name,
    place.address,
    lng,
    lat
  ].join("|");

  return `seed_${crypto.createHash("sha1").update(source).digest("hex").slice(0, 16)}`;
};

const buildSearchText = (place = {}) => [
  place.name,
  place.type,
  place.address,
  place.description,
  ...(Array.isArray(place.tags) ? place.tags : []),
  ...(Array.isArray(place.aiKeywords) ? place.aiKeywords : [])
]
  .filter(Boolean)
  .join(" ")
  .toLowerCase();

const normalizeType = (type, place = {}) => {
  const rawTypes = Array.isArray(type) ? type : [type];
  const directType = rawTypes.find((item) => PLACE_TYPE_SET.has(item));
  if (directType) return directType;

  const searchText = buildSearchText(place);
  const legacyTypes = rawTypes.map((item) => String(item || "").trim().toLowerCase());

  if (legacyTypes.includes("food")) {
    if (/(cafe|coffee|cà phê|ca phe|trà sữa|tra sua|tea|bakery|bánh|banh)/i.test(searchText)) {
      return "cafe";
    }
    return "restaurant";
  }

  if (legacyTypes.includes("cultural")) {
    if (/(bảo tàng|bao tang|museum|gallery|triển lãm|trien lam)/i.test(searchText)) {
      return "museum";
    }
    return "landmark";
  }

  if (legacyTypes.includes("nature")) {
    if (/(biển|bien|beach)/i.test(searchText)) return "beach";
    if (/(núi|nui|mountain)/i.test(searchText)) return "mountain";
    return "park";
  }

  if (legacyTypes.includes("nightlife")) {
    if (/(karaoke|club|giải trí|giai tri)/i.test(searchText)) return "entertainment";
    return "bar";
  }

  const mappedType = legacyTypes
    .map((item) => LEGACY_TYPE_MAP[item])
    .find((item) => PLACE_TYPE_SET.has(item));

  return mappedType || "restaurant";
};

const normalizeAttributes = (place = {}, normalizedType) => {
  const searchText = buildSearchText(place);
  const rawAttributes = Array.isArray(place.attributes) ? place.attributes : [];
  const attributes = rawAttributes.filter((item) => PLACE_ATTRIBUTE_SET.has(item));
  const rawType = String(place.type || "").trim().toLowerCase();

  if (rawType === "workspace" || /(coworking|workspace|học|hoc|làm việc|lam viec|wifi)/i.test(searchText)) {
    attributes.push("workspace");
  }

  if (place.outdoor === true || /(ngoài trời|ngoai troi|outdoor|sân vườn|san vuon)/i.test(searchText)) {
    attributes.push("outdoor-seating");
  }

  if (rawType === "cultural" || rawType === "nature" || ["landmark", "museum", "park", "beach", "mountain"].includes(normalizedType)) {
    attributes.push("sightseeing");
  }

  if (rawType === "nightlife" || /(nhạc sống|nhac song|live music|bar|pub|club)/i.test(searchText)) {
    attributes.push("live-music");
  }

  if (/(spa|wellness|massage|thư giãn|thu gian)/i.test(searchText)) {
    attributes.push("wellness");
  }

  return [...new Set(attributes)].filter((item) => PLACE_ATTRIBUTE_SET.has(item));
};

const normalizeEnumTags = (...tagGroups) => {
  return [...new Set(
    tagGroups
      .flat()
      .filter((tag) => PLACE_TYPE_SET.has(tag))
  )];
};

const buildPlace = async (place) => {
  const [lng, lat] = getCoordinates(place);
  const type = normalizeType(place.type, place);
  const {
    latitude,
    longitude,
    indoor,
    outdoor,
    attributes,
    placeId,
    place_id,
    ...schemaPlace
  } = place;
  const basePlace = {
    ...schemaPlace,
    indoor,
    outdoor,
    googlePlaceId: place.googlePlaceId || place.placeId || place.place_id || buildFallbackGooglePlaceId(place),
    type,
    attributes: normalizeAttributes(place, type),
    location: {
      type: "Point",
      coordinates: [lng, lat]
    },
    operatingHours: normalizeOperatingHours(place.operatingHours),
    tags: normalizeEnumTags(type, place.tags, place.aiKeywords),
    reviews: (place.reviews || []).slice(0, 20),
    aspectScores: place.aspectScores || absaService.analyzeReviews(place.reviews)
  };

  return placeClassificationService.classifyPlaceData(basePlace);
};

const seed = async () => {
  try {
    const filePath = path.join(__dirname, "places.json");
    if (!fs.existsSync(filePath)) {
      console.error("Không tìm thấy file places.json!");
      return;
    }

    const rawData = fs.readFileSync(filePath, "utf-8");
    const jsonPlaces = JSON.parse(rawData);

    await mongoose.connect(MONGO_URI, { serverSelectionTimeoutMS: 5000 });
    console.log("Connected to MongoDB...");

    await Place.deleteMany({});
    console.log("Cleared old places data.");

    console.log("Processing places through ABSA and indoor/outdoor classification...");
    const processedPlaces = [];
    const batchSize = Number(process.env.SEED_BATCH_SIZE || 10);

    for (let i = 0; i < jsonPlaces.length; i += batchSize) {
      const batch = jsonPlaces.slice(i, i + batchSize);
      processedPlaces.push(...(await Promise.all(batch.map(buildPlace))));
    }
    const inserted = await Place.insertMany(processedPlaces);
    
    console.log(`✅ Thành công! Đã nạp ${inserted.length} địa điểm vào DB.`);
  } catch (error) {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

if (require.main === module) {
  seed();
}

module.exports = {
  buildPlace,
  normalizeOperatingHours,
  getCoordinates,
  normalizeType,
  normalizeAttributes
};
