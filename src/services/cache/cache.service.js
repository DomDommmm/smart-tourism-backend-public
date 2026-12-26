const Redis = require("ioredis");

/**
 * Cache Service v2.0
 * ────────────────────
 * - get / set / del cơ bản
 * - deletePattern: xóa nhiều key theo wildcard (dùng SCAN, không KEYS)
 * - getStats: thống kê hit/miss rate
 */

let redis = null;
let stats = { hits: 0, misses: 0, sets: 0, deletes: 0 };

try {
  redis = new Redis(process.env.REDIS_URL || "redis://127.0.0.1:6379", {
    maxRetriesPerRequest: 1,
    retryStrategy: (times) => {
      if (times > 3) return null;
      return Math.min(times * 100, 2000);
    },
    lazyConnect: true
  });

  redis.on("error", (err) => {
    // Chỉ log lần đầu, không spam console
    if (err.message.includes("ECONNREFUSED") && redis._connectionErrorLogged !== true) {
      console.warn("⚠️ Redis offline — running without cache (degraded mode)");
      redis._connectionErrorLogged = true;
    }
  });

  redis.on("connect", () => {
    redis._connectionErrorLogged = false;
    console.log("✅ Redis connected successfully");
  });

  redis.connect().catch(() => {
    // Silent catch — errors handled by error event above
  });
} catch (error) {
  console.warn("⚠️ Could not initialize Redis:", error.message);
}

// ─────────────────────────────────────────────────────────────────────────────
const isReady = () => redis && redis.status === "ready";

// ─────────────────────────────────────────────────────────────────────────────
const get = async (key) => {
  if (!isReady()) return null;
  try {
    const data = await redis.get(key);
    if (data) {
      stats.hits++;
      return JSON.parse(data);
    } else {
      stats.misses++;
      return null;
    }
  } catch {
    stats.misses++;
    return null;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
const set = async (key, value, ttlSeconds = 300) => {
  if (!isReady()) return false;
  try {
    await redis.set(key, JSON.stringify(value), "EX", ttlSeconds);
    stats.sets++;
    return true;
  } catch {
    return false;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
const del = async (key) => {
  if (!isReady()) return false;
  try {
    await redis.del(key);
    stats.deletes++;
    return true;
  } catch {
    return false;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// deletePattern — Dùng SCAN (safe cho production, không block Redis)
// Ví dụ: deletePattern("recs:u4he7:*") xóa tất cả cache của geohash đó
// ─────────────────────────────────────────────────────────────────────────────
const deletePattern = async (pattern) => {
  if (!isReady()) return 0;
  try {
    let cursor = "0";
    let deletedCount = 0;

    do {
      const [newCursor, keys] = await redis.scan(cursor, "MATCH", pattern, "COUNT", 100);
      cursor = newCursor;

      if (keys.length > 0) {
        await redis.del(...keys);
        deletedCount += keys.length;
        stats.deletes += keys.length;
      }
    } while (cursor !== "0");

    return deletedCount;
  } catch (err) {
    console.error("deletePattern error:", err.message);
    return 0;
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// getStats — Cache hit rate statistics
// ─────────────────────────────────────────────────────────────────────────────
const getStats = () => {
  const total = stats.hits + stats.misses;
  const hitRate = total > 0 ? ((stats.hits / total) * 100).toFixed(1) : "0.0";
  return {
    ...stats,
    total,
    hitRate: `${hitRate}%`,
    redisStatus: isReady() ? "connected" : "offline"
  };
};

// ─────────────────────────────────────────────────────────────────────────────
const resetStats = () => {
  stats = { hits: 0, misses: 0, sets: 0, deletes: 0 };
};

const close = async () => {
  if (!redis) return;

  if (redis.status === "ready") {
    await redis.quit();
    return;
  }

  redis.disconnect();
};

module.exports = {
  get,
  set,
  del,
  deletePattern,
  getStats,
  resetStats,
  isReady,
  close
};
