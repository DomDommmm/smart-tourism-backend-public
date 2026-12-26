/**
 * Recommendation Worker
 * ─────────────────────
 * Background worker xử lý recommendation jobs async
 *
 * Chạy độc lập: node src/workers/recommendation.worker.js
 * Hoặc song song với server
 */

require("dotenv").config({ path: require("path").join(__dirname, "../../.env") });

const queueService = require("../services/queue/queue.service");
const recommendationService = require("../services/recommendation.service");
const supportMessageQueue = require("../services/support/supportMessageQueue.service");
const cacheService = require("../services/cache/cache.service");
const connectDB = require("../config/db");

console.log(`
╔══════════════════════════════════════════════╗
║  🔄 CARS Recommendation Worker Started       ║
║  Listening for background scoring jobs...    ║
╚══════════════════════════════════════════════╝
`);

// Connect to DB
connectDB();

// ─────────────────────────────────────────────────────────────────────────────
// Xử lý recommendation job
// Job data: { lat, lng, weatherContext, options, cacheKey }
// ─────────────────────────────────────────────────────────────────────────────
const handleRecommendationJob = async (jobData) => {
  const { lat, lng, weatherContext, options, cacheKey } = jobData;

  console.log(`🔍 [Worker] Processing job: lat=${lat}, lng=${lng}, intent=${options.intent}`);

  const results = await recommendationService.getRecommendations(
    lat,
    lng,
    weatherContext,
    options
  );

  // Lưu vào cache với key đã định sẵn (client sẽ dùng key này để lấy kết quả)
  if (cacheKey) {
    await cacheService.set(`job_result:${cacheKey}`, results, 600); // TTL 10 phút
  }

  console.log(`✅ [Worker] Job completed: ${results.length} recommendations`);
  return results;
};

// Đăng ký processor
queueService.processQueue("recommendations", handleRecommendationJob, 3);
queueService.processQueue(
  supportMessageQueue.SUPPORT_MESSAGE_QUEUE,
  supportMessageQueue.processSupportMessageJob,
  Number(process.env.SUPPORT_MESSAGE_QUEUE_CONCURRENCY || 5)
);

// Graceful shutdown
process.on("SIGTERM", async () => {
  console.log("🛑 Worker shutting down...");
  const recommendationQueue = queueService.getQueue("recommendations");
  const supportQueue = queueService.getQueue(supportMessageQueue.SUPPORT_MESSAGE_QUEUE);
  if (recommendationQueue) await recommendationQueue.close();
  if (supportQueue) await supportQueue.close();
  process.exit(0);
});

process.on("SIGINT", async () => {
  const recommendationQueue = queueService.getQueue("recommendations");
  const supportQueue = queueService.getQueue(supportMessageQueue.SUPPORT_MESSAGE_QUEUE);
  if (recommendationQueue) await recommendationQueue.close();
  if (supportQueue) await supportQueue.close();
  process.exit(0);
});
