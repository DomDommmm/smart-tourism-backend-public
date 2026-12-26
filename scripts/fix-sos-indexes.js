require("dotenv").config();

const mongoose = require("mongoose");
const SOS = require("../src/models/sos.model");

const LEGACY_SOS_ID_INDEX = "sosId_1";

const isLegacySosIdIndex = (index = {}) => (
  index.name === LEGACY_SOS_ID_INDEX &&
  index.key?.sosId === 1
);

const removeLegacySosIdIndex = async () => {
  const indexes = await SOS.collection.indexes();
  const legacyIndex = indexes.find(isLegacySosIdIndex);

  if (!legacyIndex) {
    return { removed: false, message: "Legacy sosId index was not present" };
  }

  await SOS.collection.dropIndex(LEGACY_SOS_ID_INDEX);
  return { removed: true, message: `Removed legacy index ${LEGACY_SOS_ID_INDEX}` };
};

const run = async () => {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is required");
  }

  await mongoose.connect(process.env.MONGO_URI);
  const result = await removeLegacySosIdIndex();
  console.log(result.message);
};

if (require.main === module) {
  run()
    .catch((error) => {
      console.error("Could not fix SOS indexes:", error.message);
      process.exitCode = 1;
    })
    .finally(async () => {
      await mongoose.disconnect();
    });
}

module.exports = {
  LEGACY_SOS_ID_INDEX,
  isLegacySosIdIndex,
  removeLegacySosIdIndex
};
