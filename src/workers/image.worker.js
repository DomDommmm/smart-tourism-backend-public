const Queue = require("bull");
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");

const CommunityPost = require("../models/communityPost.model");
const { uploadImageToFirebase } = require("../services/firebase/firebase.service");
const { PUBLIC_DIR } = require("../middlewares/upload.middleware");

const imageQueue = new Queue("image-processing", process.env.REDIS_URL || "redis://127.0.0.1:6379");

imageQueue.process(async (job) => {
  const { postId, localUrls } = job.data;
  console.log(`Processing images for post ${postId}`);

  try {
    const post = await CommunityPost.findById(postId);
    if (!post) {
      console.error(`Post ${postId} not found.`);
      return;
    }

    const firebaseUrls = [];

    for (const url of localUrls) {
      try {
        // Parse the filename from the URL (e.g. /uploads/community/123.jpg)
        const marker = "/uploads/";
        const markerIndex = url.indexOf(marker);
        
        if (markerIndex < 0) {
          // Not a local upload, keep as is
          firebaseUrls.push(url);
          continue;
        }

        const relativeUploadPath = url.slice(markerIndex + 1);
        const filePath = path.join(PUBLIC_DIR, relativeUploadPath);

        if (!fs.existsSync(filePath)) {
          console.warn(`File not found: ${filePath}`);
          firebaseUrls.push(url); // Keep original if we can't find it
          continue;
        }

        // Compress image using Sharp
        const buffer = await sharp(filePath)
          .resize({ width: 1080, withoutEnlargement: true })
          .jpeg({ quality: 80 })
          .toBuffer();

        // Upload to Firebase
        const filename = path.basename(filePath);
        const firebaseUrl = await uploadImageToFirebase(buffer, filename, "image/jpeg");
        firebaseUrls.push(firebaseUrl);

        // Delete the local file
        fs.rm(filePath, { force: true }, () => {});

      } catch (err) {
        console.error(`Error processing image ${url}:`, err);
        firebaseUrls.push(url); // Fallback to local URL if processing fails
      }
    }

    // Update the DB
    post.images = firebaseUrls;
    await post.save();
    console.log(`Finished processing images for post ${postId}`);

  } catch (err) {
    console.error(`Job failed for post ${postId}:`, err);
    throw err;
  }
});

module.exports = {
  imageQueue
};
