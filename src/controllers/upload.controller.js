const responseHelper = require("../helpers/response.helper");

const buildPublicUrl = (req, file) => (
  `${req.protocol}://${req.get("host")}/uploads/community/${file.filename}`
);

const uploadCommunityImages = (req, res) => {
  const files = Array.isArray(req.files) ? req.files : [];

  if (files.length === 0) {
    return res.status(400).json(responseHelper.error("At least one image file is required"));
  }

  return res.status(201).json(
    responseHelper.success("Images uploaded", {
      urls: files.map((file) => buildPublicUrl(req, file)),
      count: files.length
    })
  );
};

module.exports = {
  uploadCommunityImages
};
