const CONFIDENCE_THRESHOLD = Number(process.env.INDOOR_OUTDOOR_CONFIDENCE_THRESHOLD || 0.6);
const MODEL_VERSION = process.env.INDOOR_OUTDOOR_MODEL_VERSION || "indoor-outdoor-v1";
const PREFER_MANUAL_CLASSIFICATION = process.env.INDOOR_OUTDOOR_PREFER_MANUAL !== "false";

const INDOOR_TYPES = new Set(["workspace", "shopping", "shelter"]);
const OUTDOOR_TYPES = new Set(["nature", "beach", "mountain"]);

const INDOOR_KEYWORDS = [
  "air conditioner",
  "air-conditioned",
  "aircon",
  "indoor",
  "inside",
  "mall",
  "museum",
  "office",
  "library",
  "cinema",
  "trong nha",
  "trong nhà",
  "may lanh",
  "máy lạnh",
  "dieu hoa",
  "điều hòa",
  "phong lanh",
  "phòng lạnh",
  "bao tang",
  "bảo tàng",
  "trung tam thuong mai",
  "trung tâm thương mại"
];

const OUTDOOR_KEYWORDS = [
  "outdoor",
  "outside",
  "garden",
  "terrace",
  "rooftop",
  "balcony",
  "park",
  "zoo",
  "beach",
  "mountain",
  "ngoai troi",
  "ngoài trời",
  "san vuon",
  "sân vườn",
  "ban cong",
  "ban công",
  "cong vien",
  "công viên",
  "thien nhien",
  "thiên nhiên"
];

const normalizeText = (value) => {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
};

const compactText = (parts = []) => {
  return parts
    .flat()
    .filter((value) => value !== undefined && value !== null)
    .map((value) => String(value))
    .join(" ");
};

const hasKeyword = (normalizedText, keyword) => {
  const normalizedKeyword = normalizeText(keyword).trim();
  if (!normalizedKeyword) return false;

  if (normalizedKeyword.includes(" ")) {
    return normalizedText.includes(normalizedKeyword);
  }

  const escaped = normalizedKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalizedText);
};

const countSignals = (normalizedText, keywords) => {
  return keywords.reduce((count, keyword) => {
    return hasKeyword(normalizedText, keyword) ? count + 1 : count;
  }, 0);
};

const toBinary = (value) => (value ? 1 : 0);

const hasExplicitBinaryValue = (value) => {
  return value === true ||
    value === false ||
    value === 1 ||
    value === 0 ||
    value === "1" ||
    value === "0" ||
    value === "true" ||
    value === "false";
};

const parseBinaryValue = (value) => {
  return value === true || value === 1 || value === "1" || value === "true" ? 1 : 0;
};

const getEnvironmentType = ({ indoor, outdoor }) => {
  if (indoor === 1 && outdoor === 1) return "mixed";
  if (indoor === 1) return "indoor";
  if (outdoor === 1) return "outdoor";
  return "unknown";
};

const getPlaceTypes = (place = {}) => {
  if (Array.isArray(place.type)) return place.type;
  return place.type ? [place.type] : [];
};

const buildResult = ({
  indoor,
  outdoor,
  source = "unknown",
  confidence = 0,
  modelVersion = ""
}) => {
  const binary = {
    indoor: toBinary(indoor),
    outdoor: toBinary(outdoor)
  };

  return {
    ...binary,
    environmentType: getEnvironmentType(binary),
    environmentClassification: {
      source,
      confidence: Math.max(0, Math.min(1, Number(confidence) || 0)),
      modelVersion,
      classifiedAt: new Date()
    }
  };
};

const hasKnownEnvironment = (classification) => {
  return classification.environmentType && classification.environmentType !== "unknown";
};

const normalizeClassification = (classification = {}, fallback = null) => {
  const confidence = Number(classification.confidence || 0);

  if (confidence < CONFIDENCE_THRESHOLD) {
    return fallback || buildResult({ source: "unknown" });
  }

  return buildResult({
    indoor: classification.indoor,
    outdoor: classification.outdoor,
    source: classification.source || "ml",
    confidence,
    modelVersion: classification.modelVersion || MODEL_VERSION
  });
};

const classifyFromManualValues = (place = {}) => {
  if (!hasExplicitBinaryValue(place.indoor) && !hasExplicitBinaryValue(place.outdoor)) {
    return buildResult({ source: "unknown" });
  }

  return buildResult({
    indoor: parseBinaryValue(place.indoor),
    outdoor: parseBinaryValue(place.outdoor),
    source: "manual",
    confidence: 1
  });
};

const classifyByRules = (place = {}) => {
  const text = normalizeText(compactText([
    place.name,
    place.description,
    place.tags,
    place.reviews
  ]));

  const indoorSignals = countSignals(text, INDOOR_KEYWORDS);
  const outdoorSignals = countSignals(text, OUTDOOR_KEYWORDS);
  const types = getPlaceTypes(place);

  const hasIndoorType = types.some((type) => INDOOR_TYPES.has(type));
  const hasOutdoorType = types.some((type) => OUTDOOR_TYPES.has(type));
  const indoor = indoorSignals > 0 || (hasIndoorType && outdoorSignals === 0);
  const outdoor = outdoorSignals > 0 || hasOutdoorType;

  if (!indoor && !outdoor) {
    return buildResult({ source: "unknown" });
  }

  const totalSignals = indoorSignals + outdoorSignals;
  const typeSignalCount = hasIndoorType || hasOutdoorType ? 1 : 0;
  const confidence = Math.min(0.9, 0.55 + (totalSignals + typeSignalCount) * 0.1);

  return buildResult({
    indoor,
    outdoor,
    source: "rule",
    confidence
  });
};

const pickBestFallback = (...fallbacks) => {
  return fallbacks.find(hasKnownEnvironment) || buildResult({ source: "unknown" });
};

const classify = async (place = {}) => {
  const manualFallback = classifyFromManualValues(place);
  if (PREFER_MANUAL_CLASSIFICATION && hasKnownEnvironment(manualFallback)) {
    return manualFallback;
  }

  const ruleFallback = classifyByRules(place);
  const fallback = pickBestFallback(manualFallback, ruleFallback);

  if (!Array.isArray(place.reviews) || place.reviews.length === 0) {
    return fallback;
  }

  let indoorOutdoorService;
  try {
    indoorOutdoorService = require("../ai/indoor_outdoor.service");
  } catch {
    return fallback;
  }

  const mlClassification = await indoorOutdoorService.classify(place.reviews);

  return normalizeClassification(
    {
      ...mlClassification,
      source: "ml",
      modelVersion: MODEL_VERSION
    },
    fallback
  );
};

module.exports = {
  classify,
  classifyFromManualValues,
  classifyByRules,
  normalizeClassification,
  getEnvironmentType,
  buildResult
};
