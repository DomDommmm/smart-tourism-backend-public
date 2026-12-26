const test = require("node:test");
const assert = require("node:assert/strict");

const SOS = require("../src/models/sos.model");
const {
  isLegacySosIdIndex
} = require("../scripts/fix-sos-indexes");

test("SOS schema uses MongoDB _id instead of the removed sosId field", () => {
  assert.equal(SOS.schema.path("sosId"), undefined);
  assert.ok(SOS.schema.path("_id"));
});

test("legacy sosId index detection only matches the obsolete index", () => {
  assert.equal(isLegacySosIdIndex({ name: "sosId_1", key: { sosId: 1 }, unique: true }), true);
  assert.equal(isLegacySosIdIndex({ name: "user_1", key: { user: 1 } }), false);
  assert.equal(isLegacySosIdIndex({ name: "sosId_1", key: { sosId: -1 } }), false);
});
