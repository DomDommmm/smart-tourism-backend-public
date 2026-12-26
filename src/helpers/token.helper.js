/**
 * Token Helper
 *
 * Access tokens are signed JWTs. Refresh tokens are opaque random values whose
 * hashes are persisted server-side.
 */

const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const ACCESS_TOKEN_EXPIRY_SECONDS = Number(process.env.ACCESS_TOKEN_EXPIRES_IN_SECONDS) || 15 * 60;
const ACCESS_TOKEN_EXPIRY_MS = ACCESS_TOKEN_EXPIRY_SECONDS * 1000;
const REFRESH_TOKEN_EXPIRY_SECONDS = Number(process.env.REFRESH_TOKEN_EXPIRES_IN_SECONDS) || 7 * 24 * 60 * 60;
const REFRESH_TOKEN_EXPIRY_MS = REFRESH_TOKEN_EXPIRY_SECONDS * 1000;
const blacklistedTokens = new Map();

const getTokenSecret = () => {
  const tokenSecret = process.env.JWT_SECRET || process.env.TOKEN_SECRET;
  if (!tokenSecret) {
    throw new Error("JWT secret is not configured");
  }
  return tokenSecret;
};

const blacklistToken = (token, expiresAt) => {
  if (!token) return;
  blacklistedTokens.set(token, expiresAt || Date.now() + ACCESS_TOKEN_EXPIRY_MS);
};

const isTokenBlacklisted = (token) => {
  const expiresAt = blacklistedTokens.get(token);
  if (!expiresAt) {
    return false;
  }

  if (Date.now() > expiresAt) {
    blacklistedTokens.delete(token);
    return false;
  }

  return true;
};

const generateAccessToken = (subject) => {
  return jwt.sign(
    { sub: subject.toString(), jti: crypto.randomUUID(), type: "access" },
    getTokenSecret(),
    { expiresIn: ACCESS_TOKEN_EXPIRY_SECONDS }
  );
};

const generateRefreshToken = () => crypto.randomBytes(64).toString("base64url");

const hashRefreshToken = (token) => crypto
  .createHash("sha256")
  .update(token)
  .digest("hex");

const validateToken = (token) => {
  if (!token || typeof token !== "string") {
    return null;
  }

  if (isTokenBlacklisted(token)) {
    return null;
  }

  try {
    const payload = jwt.verify(token, getTokenSecret());
    if (!payload || !payload.sub || (payload.type && payload.type !== "access")) {
      return null;
    }

    const expiresAt = payload.exp ? payload.exp * 1000 : Date.now() + ACCESS_TOKEN_EXPIRY_MS;
    return {
      sub: payload.sub,
      exp: payload.exp,
      iat: payload.iat,
      jti: payload.jti,
      expiresAt,
      isValid: true
    };
  } catch (_error) {
    return null;
  }
};

const extractFromHeader = (authHeader) => {
  if (!authHeader || typeof authHeader !== "string") {
    return null;
  }

  const parts = authHeader.split(" ");
  if (parts.length !== 2 || parts[0].toLowerCase() !== "bearer") {
    return null;
  }

  return parts[1];
};

const extractFromRequest = (req) => {
  const tokenFromHeader = extractFromHeader(req.headers["authorization"]);
  if (tokenFromHeader) {
    return tokenFromHeader;
  }

  return req.cookies?.accessToken || req.cookies?.token || null;
};

const getRefreshTokenExpiresAt = () => new Date(Date.now() + REFRESH_TOKEN_EXPIRY_MS);

module.exports = {
  ACCESS_TOKEN_EXPIRY_SECONDS,
  REFRESH_TOKEN_EXPIRY_SECONDS,
  generateToken: generateAccessToken,
  generateAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiresAt,
  validateToken,
  extractFromHeader,
  extractFromRequest,
  blacklistToken,
  isTokenBlacklisted,
  getUserFromToken: validateToken
};

