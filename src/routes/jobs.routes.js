/**
 * Jobs Routes
 * GET /api/jobs/:jobId — Kiểm tra trạng thái background job
 */

const express = require("express");
const router = express.Router();
const queueService = require("../services/queue/queue.service");
const cacheService = require("../services/cache/cache.service");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

/**
 * GET /api/jobs/queue/stats
 * Thống kê queue
 */
router.get("/queue/stats", authenticateToken, authorizeRoles("admin"), async (req, res, next) => {
  try {
    if (!queueService.isAvailable()) {
      return res.status(503).json({ success: false, error: "Queue service unavailable" });
    }

    const queueName = req.query.queue || "recommendations";
    const stats = await queueService.getQueueStats(queueName);
    res.status(200).json({ success: true, data: stats });
  } catch (error) {
    next(error);
  }
});

router.get("/:queueName/:jobId", authenticateToken, allowAppUsers, async (req, res, next) => {
  try {
    const { queueName, jobId } = req.params;

    if (!queueService.isAvailable()) {
      return res.status(503).json({
        success: false,
        error: "Queue service không khả dụng."
      });
    }

    const jobStatus = await queueService.getJobStatus(queueName, jobId);

    if (!jobStatus) {
      return res.status(404).json({
        success: false,
        error: `Job ${jobId} không tìm thấy trong queue ${queueName}`
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        ...jobStatus,
        polling: jobStatus.state === "waiting" || jobStatus.state === "active"
          ? { message: "Job đang xử lý. Thử lại sau 1-2 giây.", pollAgainMs: 1500 }
          : null
      }
    });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/jobs/:jobId
 * Kiểm tra trạng thái một async recommendation job
 */
router.get("/:jobId", authenticateToken, allowAppUsers, async (req, res, next) => {
  try {
    const { jobId } = req.params;

    if (!queueService.isAvailable()) {
      return res.status(503).json({
        success: false,
        error: "Queue service không khả dụng. Gọi trực tiếp GET /api/recommend/places."
      });
    }

    const jobStatus = await queueService.getJobStatus("recommendations", jobId);

    if (!jobStatus) {
      return res.status(404).json({
        success: false,
        error: `Job ${jobId} không tìm thấy`
      });
    }

    // Nếu hoàn thành → cũng thử lấy từ cache (kết quả đầy đủ hơn)
    let result = jobStatus.result;
    if (jobStatus.state === "completed" && !result) {
      result = await cacheService.get(`job_result:${jobId}`);
    }

    return res.status(200).json({
      success: true,
      data: {
        ...jobStatus,
        result,
        polling: jobStatus.state === "waiting" || jobStatus.state === "active"
          ? { message: "Job đang xử lý. Thử lại sau 1-2 giây.", pollAgainMs: 1500 }
          : null
      }
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
