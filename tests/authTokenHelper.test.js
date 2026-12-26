const assert = require("node:assert/strict");
const test = require("node:test");

process.env.JWT_SECRET = process.env.JWT_SECRET || "test-secret-for-auth-token-helper";
process.env.ACCESS_TOKEN_EXPIRES_IN_SECONDS = "900";
process.env.REFRESH_TOKEN_EXPIRES_IN_SECONDS = "604800";

const tokenHelper = require("../src/helpers/token.helper");

test("generateAccessToken creates a valid 15-minute access token", () => {
  const token = tokenHelper.generateAccessToken("507f1f77bcf86cd799439011");
  const decoded = tokenHelper.validateToken(token);

  assert.equal(decoded.isValid, true);
  assert.equal(decoded.sub, "507f1f77bcf86cd799439011");
  assert.equal(decoded.exp - decoded.iat, 900);
});

test("refresh tokens are opaque and are compared through hashes", () => {
  const refreshToken = tokenHelper.generateRefreshToken();
  const tokenHash = tokenHelper.hashRefreshToken(refreshToken);

  assert.equal(typeof refreshToken, "string");
  assert.equal(refreshToken.length > 40, true);
  assert.equal(tokenHelper.hashRefreshToken(refreshToken), tokenHash);
  assert.notEqual(tokenHash, refreshToken);
});
