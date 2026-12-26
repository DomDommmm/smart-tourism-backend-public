/**
 * Queue Service — Bull (Redis-based Message Queue)
 * ─────────────────────────────────────────────────
 * Đẩy xử lý nặng (AI scoring) xuống background worker
 * API phản hồi ngay lập tức (<200ms) với jobId
 * Client có thể poll GET /api/jobs/:jobId để lấy kết quả
 */

let Bull;
let queues = {};
let bullAvailable = false;

// Lazy load Bull — nếu chưa cài thì degrade gracefully
try {
  Bull = require("bull");
  bullAvailable = true;
} catch {
  console.warn("⚠️ Bull not installed — queue features disabled. Run: npm install bull");
}

const REDIS_URL = process.env.REDIS_URL || "redis://127.0.0.1:6379";

/**
 * Lấy hoặc tạo queue theo tên
 */
const getQueue = (queueName) => {
  if (!bullAvailable) return null;
  if (!queues[queueName]) {
    queues[queueName] = new Bull(queueName, REDIS_URL, {
      defaultJobOptions: {
        removeOnComplete: 100, // Giữ 100 job hoàn thành gần nhất
        removeOnFail: 50,      // Giữ 50 job thất bại gần nhất
        attempts: 3,           // Retry 3 lần nếu thất bại
        backoff: {
          type: "exponential",
          delay: 1000          // Bắt đầu từ 1s, tăng gấp đôi mỗi lần
        }
      }
    });

    queues[queueName].on("error", (err) => {
      console.error(`[Queue:${queueName}] Error:`, err.message);
    });

    console.log(`📦 [Queue] Created queue: ${queueName}`);
  }
  return queues[queueName];
};

/**
 * Thêm job vào queue
 * @returns {Object} { jobId } để client poll kết quả
 */
const addJob = async (queueName, data, options = {}) => {
  const queue = getQueue(queueName);
  if (!queue) {
    throw new Error("Queue service unavailable (Bull not installed)");
  }

  const job = await queue.add(data, {
    priority: options.priority || 0,
    delay: options.delay || 0,
    ...options
  });

  console.log(`📤 [Queue:${queueName}] Job added: ${job.id}`);
  return { jobId: job.id.toString(), queueName };
};

/**
 * Đăng ký processor (worker) cho queue
 */
const processQueue = (queueName, handler, concurrency = 3) => {
  const queue = getQueue(queueName);
  if (!queue) return;

  queue.process(concurrency, async (job) => {
    console.log(`⚙️ [Worker:${queueName}] Processing job ${job.id}`);
    return handler(job.data);
  });

  queue.on("completed", (job, result) => {
    console.log(`✅ [Worker:${queueName}] Job ${job.id} completed`);
  });

  queue.on("failed", (job, err) => {
    console.error(`❌ [Worker:${queueName}] Job ${job.id} failed:`, err.message);
  });

  console.log(`🔄 [Worker:${queueName}] Processor registered (concurrency=${concurrency})`);
};

/**
 * Lấy trạng thái và kết quả của job
 */
const getJobStatus = async (queueName, jobId) => {
  const queue = getQueue(queueName);
  if (!queue) return null;

  const job = await queue.getJob(jobId);
  if (!job) return null;

  const state = await job.getState();
  const progress = job._progress;

  return {
    jobId: job.id.toString(),
    state,           // waiting | active | completed | failed | delayed
    progress,
    result: state === "completed" ? job.returnvalue : null,
    failReason: state === "failed" ? job.failedReason : null,
    createdAt: new Date(job.timestamp).toISOString(),
    processedAt: job.processedOn ? new Date(job.processedOn).toISOString() : null,
    finishedAt: job.finishedOn ? new Date(job.finishedOn).toISOString() : null
  };
};

/**
 * Lấy thống kê queue
 */
const getQueueStats = async (queueName) => {
  const queue = getQueue(queueName);
  if (!queue) return null;

  const [waiting, active, completed, failed, delayed] = await Promise.all([
    queue.getWaitingCount(),
    queue.getActiveCount(),
    queue.getCompletedCount(),
    queue.getFailedCount(),
    queue.getDelayedCount()
  ]);

  return { queueName, waiting, active, completed, failed, delayed };
};

module.exports = {
  getQueue,
  addJob,
  processQueue,
  getJobStatus,
  getQueueStats,
  isAvailable: () => bullAvailable
};
