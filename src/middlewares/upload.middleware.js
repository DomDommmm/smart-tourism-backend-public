const fs = require("fs");
const path = require("path");

const multer = require("multer");

const PUBLIC_DIR = path.join(__dirname, "..", "..", "public");
const UPLOAD_DIR = path.join(PUBLIC_DIR, "uploads", "community");

fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// IMPORTANT FOR FUTURE DEVELOPERS:
// This project intentionally stores uploaded community images on the local
// backend server filesystem under public/uploads/community because it is a
// small academic/coursework deployment. For production, replace this middleware
// with durable object storage such as AWS S3, Cloudinary, or a CDN-backed bucket.
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const extension = path.extname(file.originalname || "").toLowerCase();
    const safeExtension = extension && extension.length <= 10 ? extension : "";
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${safeExtension}`);
  }
});

const imageFileFilter = (_req, file, cb) => {
  if (file.mimetype?.startsWith("image/")) {
    cb(null, true);
    return;
  }

  const error = new Error("Only image uploads are allowed");
  error.status = 400;
  cb(error);
};

const communityImageUpload = multer({
  storage,
  fileFilter: imageFileFilter,
  limits: {
    files: 6,
    fileSize: 5 * 1024 * 1024
  }
});

module.exports = {
  PUBLIC_DIR,
  UPLOAD_DIR,
  communityImageUpload
};
