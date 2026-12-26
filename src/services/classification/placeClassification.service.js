const Place = require("../../models/place.model");
const indoorOutdoorClassifier = require("./indoorOutdoorClassifier.service");

const applyEnvironmentClassification = (placeData, classification) => {
  const { indoor, outdoor, ...schemaPlaceData } = placeData;

  return {
    ...schemaPlaceData,
    environmentType: classification.environmentType,
    environmentClassification: classification.environmentClassification
  };
};

const classifyPlaceData = async (placeData) => {
  const classification = await indoorOutdoorClassifier.classify(placeData);
  return applyEnvironmentClassification(placeData, classification);
};

const classifyAndUpdatePlace = async (placeId) => {
  const place = await Place.findById(placeId).lean();
  if (!place) {
    return null;
  }

  const classification = await indoorOutdoorClassifier.classify(place);

  return Place.findByIdAndUpdate(
    placeId,
    {
      environmentType: classification.environmentType,
      environmentClassification: classification.environmentClassification
    },
    { new: true }
  ).lean();
};

module.exports = {
  applyEnvironmentClassification,
  classifyPlaceData,
  classifyAndUpdatePlace
};
