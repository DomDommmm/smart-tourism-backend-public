/**
 * Validation Helper
 * Input validation for auth & recommendation endpoints
 */
const { PLACE_TYPE_ENUM, PLACE_ATTRIBUTE_ENUM } = require("../utils/placeTaxonomy");

const USER_ENVIRONMENT_ENUM = ["any", "indoor", "outdoor", "mixed"];
const USER_PREFERENCE_ASPECTS = [
  "quiet",
  "wifi",
  "spacious",
  "service",
  "view",
  "food_quality",
  "ambiance"
];

const normalizeEnumArray = (value, allowedValues) => {
  if (!Array.isArray(value)) return null;
  const allowed = new Set(allowedValues);
  const normalized = [];

  for (const item of value) {
    const candidate = typeof item === "string" ? item.trim().toLowerCase() : "";
    if (!candidate || !allowed.has(candidate)) {
      return null;
    }
    if (!normalized.includes(candidate)) {
      normalized.push(candidate);
    }
  }

  return normalized;
};

const normalizePreferenceNumber = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1) return null;
  return numeric;
};

/**
 * Normalize email (lowercase + trim)
 * @param {string} email
 * @returns {string}
 */
const normalizeEmail = (email) => {
  if (!email || typeof email !== 'string') return '';
  return email.toLowerCase().trim();
};

/**
 * Validate email format
 * @param {string} email
 * @returns {boolean}
 */
const isValidEmail = (email) => {
  if (!email || typeof email !== "string") {
    return false;
  }

  const normalized = email.trim();
  if (!normalized || normalized.length > 254) {
    return false;
  }

  if (/\s/.test(normalized)) {
    return false;
  }

  const atIndex = normalized.indexOf("@");
  if (atIndex <= 0 || atIndex !== normalized.lastIndexOf("@")) {
    return false;
  }

  const local = normalized.slice(0, atIndex);
  const domain = normalized.slice(atIndex + 1);

  if (!local || !domain) {
    return false;
  }

  if (!domain.includes(".") || domain.startsWith(".") || domain.endsWith(".")) {
    return false;
  }

  return true;
};

/**
 * Validate password strength
 * Requirements:
 * - At least 6 characters
 * - Can be simple for mock (real: alphanumeric + special chars)
 * 
 * @param {string} password
 * @returns {boolean}
 */
const isValidPassword = (password) => {
  return password && password.length >= 6;
};

/**
 * Validate name (at least 2 characters)
 * @param {string} name
 * @returns {boolean}
 */
const isValidName = (name) => {
  return name && name.trim().length >= 2;
};

/**
 * Validate register input
 * @param {object} body { name, email, password }
 * @returns {object} { isValid, errors }
 */
const validateRegisterInput = (body) => {
  const errors = [];

  if (!isValidName(body.name)) {
    errors.push("Name must be at least 2 characters");
  }

  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) {
    errors.push("Email format is invalid");
  }

  if (!isValidPassword(body.password)) {
    errors.push("Password must be at least 6 characters");
  }

  return {
    isValid: errors.length === 0,
    errors,
    normalizedEmail: email
  };
};

/**
 * Validate login input
 * @param {object} body { email, password }
 * @returns {object} { isValid, errors }
 */
const validateLoginInput = (body) => {
  const errors = [];

  const email = normalizeEmail(body.email);
  if (!isValidEmail(email)) {
    errors.push("Email format is invalid");
  }

  if (!body.password) {
    errors.push("Password is required");
  }

  return {
    isValid: errors.length === 0,
    errors,
    normalizedEmail: email
  };
};

/**
 * Validate feedback input
 * @param {object} body { placeId, rating, clicked, visitedDuration }
 * @returns {object} { isValid, errors, validated }
 */
const validateFeedbackInput = (body) => {
  const errors = [];
  const validated = {};

  if (!body.placeId || typeof body.placeId !== "string" || body.placeId.trim().length === 0) {
    errors.push("placeId is required");
  } else {
    validated.placeId = body.placeId.trim();
  }

  if (body.rating === undefined || body.rating === null || body.rating === "") {
    errors.push("Rating is required");
  } else {
    const rating = Number(body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      errors.push("Rating must be an integer between 1 and 5");
    }
    validated.rating = rating;
  }

  if (body.clicked === undefined || body.clicked === null) {
    errors.push("clicked is required");
  } else if (typeof body.clicked === "boolean") {
    validated.clicked = body.clicked;
  } else if (body.clicked === "true" || body.clicked === "false") {
    validated.clicked = body.clicked === "true";
  } else {
    errors.push("clicked must be a boolean");
  }

  if (body.visitedDuration === undefined || body.visitedDuration === null || body.visitedDuration === "") {
    validated.visitedDuration = 0;
  } else {
    const duration = Number(body.visitedDuration);
    if (!Number.isFinite(duration) || duration < 0 || duration > 8 * 3600) {
      errors.push("visitedDuration must be a number between 0 and 28800 seconds");
    } else {
      validated.visitedDuration = duration;
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated
  };
};

/**
 * Validate recommendation query params
 * @param {object} query { lat, lng, radius, limit }
 * @returns {object} { isValid, errors }
 */
const validateRecommendationQuery = (query) => {
  const errors = [];

  // Check for undefined/null/NaN (allows 0 as valid coordinate)
  if (query.lat === undefined || query.lat === null || isNaN(query.lat)) {
    errors.push("lat (latitude) is required and must be a number");
  }

  if (query.lng === undefined || query.lng === null || isNaN(query.lng)) {
    errors.push("lng (longitude) is required and must be a number");
  }

  const lat = Number(query.lat);
  const lng = Number(query.lng);

  if (lat < -90 || lat > 90) {
    errors.push("lat must be between -90 and 90");
  }

  if (lng < -180 || lng > 180) {
    errors.push("lng must be between -180 and 180");
  }

  if (query.radius !== undefined && query.radius !== null && query.radius !== "") {
    const radius = Number(query.radius);
    if (!Number.isFinite(radius) || radius <= 0 || radius > 50) {
      errors.push("radius must be a number greater than 0 and less than or equal to 50");
    }
  }

  if (query.limit !== undefined && query.limit !== null && query.limit !== "") {
    const limit = Number(query.limit);
    if (!Number.isInteger(limit) || limit <= 0 || limit > 50) {
      errors.push("limit must be an integer greater than 0 and less than or equal to 50");
    }
  }

  return {
    isValid: errors.length === 0,
    errors
  };
};

const validateIntentPromptInput = (body = {}) => {
  const errors = [];
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (!prompt) {
    errors.push("prompt is required");
  } else if (prompt.length > 1000) {
    errors.push("prompt must be at most 1000 characters");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated: { prompt }
  };
};

const validateUserPreferencesInput = (body = {}) => {
  const errors = [];
  const validated = {};

  if (body.preferences !== undefined) {
    if (!body.preferences || typeof body.preferences !== "object" || Array.isArray(body.preferences)) {
      errors.push("preferences must be an object");
    } else {
      const preferences = {};

      for (const aspect of USER_PREFERENCE_ASPECTS) {
        if (body.preferences[aspect] === undefined) continue;
        const normalized = normalizePreferenceNumber(body.preferences[aspect]);
        if (normalized === null) {
          errors.push(`${aspect} must be a number between 0 and 1`);
        } else {
          preferences[aspect] = normalized;
        }
      }

      if (body.preferences.tags !== undefined) {
        if (!body.preferences.tags || typeof body.preferences.tags !== "object" || Array.isArray(body.preferences.tags)) {
          errors.push("preferences.tags must be an object");
        } else {
          const allowedTags = new Set([...PLACE_TYPE_ENUM, ...PLACE_ATTRIBUTE_ENUM]);
          const tags = {};

          for (const [key, value] of Object.entries(body.preferences.tags)) {
            const normalizedKey = typeof key === "string" ? key.trim().toLowerCase() : "";
            const normalizedValue = normalizePreferenceNumber(value);

            if (!normalizedKey || !allowedTags.has(normalizedKey)) {
              errors.push(`preferences.tags.${key} is not a supported place type or attribute`);
              continue;
            }

            if (normalizedValue === null) {
              errors.push(`preferences.tags.${key} must be a number between 0 and 1`);
              continue;
            }

            tags[normalizedKey] = normalizedValue;
          }

          preferences.tags = tags;
        }
      }

      validated.preferences = preferences;
    }
  }

  if (body.preferredTypes !== undefined) {
    const preferredTypes = normalizeEnumArray(body.preferredTypes, PLACE_TYPE_ENUM);
    if (!preferredTypes) {
      errors.push(`preferredTypes must be an array of supported place types: ${PLACE_TYPE_ENUM.join(", ")}`);
    } else {
      validated.preferredTypes = preferredTypes;
    }
  }

  if (body.preferredAttributes !== undefined) {
    const preferredAttributes = normalizeEnumArray(body.preferredAttributes, PLACE_ATTRIBUTE_ENUM);
    if (!preferredAttributes) {
      errors.push(`preferredAttributes must be an array of supported place attributes: ${PLACE_ATTRIBUTE_ENUM.join(", ")}`);
    } else {
      validated.preferredAttributes = preferredAttributes;
    }
  }

  if (body.preferredEnvironment !== undefined) {
    const preferredEnvironment = typeof body.preferredEnvironment === "string"
      ? body.preferredEnvironment.trim().toLowerCase()
      : "";

    if (!USER_ENVIRONMENT_ENUM.includes(preferredEnvironment)) {
      errors.push(`preferredEnvironment must be one of: ${USER_ENVIRONMENT_ENUM.join(", ")}`);
    } else {
      validated.preferredEnvironment = preferredEnvironment;
    }
  }

  if (Object.keys(validated).length === 0 && errors.length === 0) {
    errors.push("At least one preference field is required");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated
  };
};

/**
 * Validate placeId format
 * @param {string} placeId
 * @returns {boolean}
 */
const isValidPlaceId = (placeId) => {
  return /^place_\d+$/.test(placeId);
};

const normalizeGroupName = (name) => {
  return typeof name === "string" ? name.trim() : "";
};

const validateGroupNameInput = (body = {}) => {
  const errors = [];
  const name = normalizeGroupName(body.name);

  if (!name) {
    errors.push("Group name is required");
  } else if (name.length < 3 || name.length > 100) {
    errors.push("Group name must be between 3 and 100 characters");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated: { name }
  };
};

const validateJoinGroupInput = (body = {}) => {
  const errors = [];
  const code = typeof body.code === "string" ? body.code.trim().toUpperCase() : "";

  if (!code) {
    errors.push("Invite code is required");
  } else if (!/^[A-Z0-9-]{4,20}$/.test(code)) {
    errors.push("Invite code format is invalid");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated: { code }
  };
};

const parseBooleanValue = (value) => {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
};

const validateGroupLocationInput = (body = {}) => {
  const errors = [];
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  let accuracy = body.accuracy;
  if (accuracy === "") accuracy = undefined;
  const battery = body.battery === undefined ? undefined : body.battery;
  const isGhost = body.isGhost === undefined ? undefined : parseBooleanValue(body.isGhost);

  if (body.lat === undefined || body.lat === null || body.lat === "" || !Number.isFinite(lat) || lat < -90 || lat > 90) {
    errors.push("lat must be a number between -90 and 90");
  }

  if (body.lng === undefined || body.lng === null || body.lng === "" || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    errors.push("lng must be a number between -180 and 180");
  }

  if (accuracy !== undefined && accuracy !== null) {
    if (!["weak", "medium", "strong"].includes(accuracy)) {
      const numAccuracy = Number(accuracy);
      if (!Number.isFinite(numAccuracy) || numAccuracy < 0) {
        errors.push("accuracy must be a non-negative number in meters, or one of 'weak', 'medium', 'strong'");
      } else {
        accuracy = numAccuracy;
      }
    }
  }

  if (battery !== undefined && battery !== null && (typeof battery !== "string" || battery.trim().length > 20)) {
    errors.push("battery must be a string with at most 20 characters");
  }

  if (body.isGhost !== undefined && isGhost === null) {
    errors.push("isGhost must be a boolean");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated: {
      lat,
      lng,
      ...(accuracy !== undefined && { accuracy }),
      ...(battery !== undefined && { battery: battery === null ? null : battery.trim() }),
      ...(isGhost !== undefined && { isGhost })
    }
  };
};

const validateTransferHostInput = (body = {}) => {
  const errors = [];
  const newHostId = typeof body.newHostId === "string" ? body.newHostId.trim() : "";

  if (!newHostId) {
    errors.push("newHostId is required");
  }

  return {
    isValid: errors.length === 0,
    errors,
    validated: { newHostId }
  };
};

module.exports = {
  normalizeEmail,
  isValidEmail,
  isValidPassword,
  isValidName,
  validateRegisterInput,
  validateLoginInput,
  validateFeedbackInput,
  validateRecommendationQuery,
  validateIntentPromptInput,
  validateUserPreferencesInput,
  isValidPlaceId,
  validateGroupNameInput,
  validateJoinGroupInput,
  validateGroupLocationInput,
  validateTransferHostInput
};
