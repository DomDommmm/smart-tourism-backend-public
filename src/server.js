/**
 * Server Initialization — CARS v2.0
 * Smart Tourism Backend
 */

require("dotenv").config();

const app = require("./app");
const connectDB = require("./config/db");
const { initSocket } = require("./socket");
const { initializeFirebase } = require("./services/firebase/firebase.service");

const PORT = process.env.PORT || 3000;
const NODE_ENV = process.env.NODE_ENV || "development";

const startServer = async () => {
  // ===== DATABASE CONNECTION =====
  await connectDB();

  // ===== FIREBASE INITIALIZATION =====
  initializeFirebase();

  // ===== WORKERS =====
  require("./workers/image.worker");

  // ===== CRON JOBS =====
  require("./cron/subscription.cron");

  // ===== START SERVER =====
  const server = app.listen(PORT, () => {
  console.log(`
╔════════════════════════════════════════════════════════╗
║   🚀 CARS Smart Tourism Server v2.0 Started!           ║
╠════════════════════════════════════════════════════════╣
║   Environment : ${NODE_ENV.padEnd(37)}║
║   Port        : ${PORT.toString().padEnd(37)}║
║   URL         : http://localhost:${PORT}${" ".repeat(28 - PORT.toString().length)}║
╠════════════════════════════════════════════════════════╣
║   📍 Auth Endpoints                                    ║
║      POST /api/auth/register     — Đăng ký            ║
║      POST /api/auth/login        — Đăng nhập          ║
║      POST /api/auth/logout       — Đăng xuất          ║
║      PUT  /api/auth/preferences  — Cập nhật sở thích  ║
╠════════════════════════════════════════════════════════╣
║   🗺️  Recommendation Endpoints                         ║
║      GET  /api/recommend/places  — Gợi ý địa điểm     ║
║      GET  /api/recommend/places/:id — Chi tiết        ║
║      POST /api/recommend/feedback — Gửi feedback      ║
╠════════════════════════════════════════════════════════╣
║   ⚙️  System Endpoints                                  ║
║      GET  /api/admin/cache/stats — Cache stats        ║
║      GET  /api/jobs/:jobId       — Job status         ║
╚════════════════════════════════════════════════════════╝

💡 Quick Start:
   1. node seed.js                    — Seed 18 địa điểm vào MongoDB
   2. POST /api/auth/register          — Tạo tài khoản
   3. GET  /api/recommend/places?lat=21.03&lng=105.84&intent=study
`);
});
initSocket(server);

// ===== GRACEFUL SHUTDOWN =====
const gracefulShutdown = (signal) => {
  console.log(`\n${signal} received: closing HTTP server gracefully...`);
  server.close(() => {
    console.log("HTTP server closed.");
    process.exit(0);
  });
};

process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));
process.on("SIGINT",  () => gracefulShutdown("SIGINT"));

process.on("uncaughtException", (error) => {
  console.error("🔥 Uncaught Exception:", error.message);
  process.exit(1);
});

process.on("unhandledRejection", (reason) => {
  console.error("🔥 Unhandled Rejection:", reason);
  process.exit(1);
});
};

startServer();
