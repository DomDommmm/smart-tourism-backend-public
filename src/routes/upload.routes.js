const express = require("express");
const router = express.Router();

const uploadController = require("../controllers/upload.controller");
const responseHelper = require("../helpers/response.helper");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const { communityImageUpload } = require("../middlewares/upload.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

const handleUploadError = (error, _req, res, next) => {
  if (!error) return next();

  return res.status(error.status || 400).json(
    responseHelper.error(error.message || "Image upload failed")
  );
};

router.post(
  "/",
  authenticateToken,
  allowAppUsers,
  communityImageUpload.array("images", 6),
  handleUploadError,
  uploadController.uploadCommunityImages
);

module.exports = router;
