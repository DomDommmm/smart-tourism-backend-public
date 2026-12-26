const { initializeApp, cert, getApps } = require("firebase-admin/app");
const { getStorage } = require("firebase-admin/storage");
const crypto = require("crypto");
const path = require("path");

let bucket;

const initializeFirebase = () => {
  if (getApps().length > 0) {
    return;
  }

  try {
    let serviceAccount;

    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
    } else {
      console.warn("FIREBASE_SERVICE_ACCOUNT_JSON not found in environment. Firebase CDN upload will be disabled.");
      return;
    }

    initializeApp({
      credential: cert(serviceAccount),
      storageBucket: `${serviceAccount.project_id}.firebasestorage.app`
    });

    bucket = getStorage().bucket();
    console.log("Firebase Storage successfully initialized from JSON string.");
  } catch (error) {
    console.error("Failed to initialize Firebase Admin SDK:", error);
  }
};

/**
 * Uploads a buffer to Firebase Storage.
 * @param {Buffer} buffer - The file buffer.
 * @param {string} originalFilename - The original filename.
 * @param {string} mimeType - The file MIME type (e.g. image/jpeg).
 * @returns {Promise<string>} - The public URL of the uploaded image.
 */
const uploadImageToFirebase = async (buffer, originalFilename, mimeType = 'image/jpeg') => {
  if (!bucket) {
    throw new Error("Firebase bucket not initialized.");
  }

  const extension = path.extname(originalFilename || "").toLowerCase() || '.jpg';
  const uniqueId = crypto.randomUUID();
  const filename = `community/${Date.now()}-${uniqueId}${extension}`;

  const file = bucket.file(filename);

  await file.save(buffer, {
    metadata: {
      contentType: mimeType,
      cacheControl: "public, max-age=31536000"
    }
  });

  await file.makePublic();

  return `https://storage.googleapis.com/${bucket.name}/${filename}`;
};

module.exports = {
  initializeFirebase,
  uploadImageToFirebase
};
