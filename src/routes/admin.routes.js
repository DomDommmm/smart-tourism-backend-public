/**
 * Admin Routes
 * GET    /api/admin/cache/stats  — Thống kê cache hit/miss rate
 * DELETE /api/admin/cache/flush  — Xóa toàn bộ cache (development only)
 * GET    /api/admin/absa/intents — Xem intent vectors (debug)
 */

const express = require("express");
const router = express.Router();
const cacheService = require("../services/cache/cache.service");
const { INTENT_VECTORS } = require("../services/ai/absa.service");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

router.use(authenticateToken, authorizeRoles("admin"));

/**
 * GET /api/admin/cache/stats
 */
router.get("/cache/stats", (req, res) => {
  const stats = cacheService.getStats();
  res.status(200).json({
    success: true,
    data: {
      ...stats,
      description: {
        hits: "Số lần lấy dữ liệu từ cache thành công",
        misses: "Số lần không tìm thấy trong cache (phải query DB)",
        sets: "Số lần ghi vào cache",
        deletes: "Số lần xóa cache",
        hitRate: "Tỷ lệ cache hit (cao = tốt)"
      }
    }
  });
});

/**
 * DELETE /api/admin/cache/flush
 * WARNING: Chỉ dùng trong development
 */
router.delete("/cache/flush", async (req, res) => {
  if (process.env.NODE_ENV === "production") {
    return res.status(403).json({
      success: false,
      error: "Không được phép xóa cache trong môi trường production"
    });
  }

  const count = await cacheService.deletePattern("recs:*");
  cacheService.resetStats();

  res.status(200).json({
    success: true,
    message: `Đã xóa ${count} cache entries`,
    data: { deletedCount: count }
  });
});

/**
 * GET /api/admin/absa/intents
 * Xem cấu hình intent vectors của ABSA model
 */
router.get("/absa/intents", (req, res) => {
  res.status(200).json({
    success: true,
    message: "ABSA Intent Vectors — trọng số aspect cho từng intent",
    data: INTENT_VECTORS
  });
});

module.exports = router;
