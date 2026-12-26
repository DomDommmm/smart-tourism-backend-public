const mongoose = require("mongoose");
const os = require("os");

const getSystemHealth = async () => {
  const dbStatus = mongoose.connection.readyState === 1 ? "connected" : "disconnected";
  
  return {
    status: dbStatus === "connected" ? "healthy" : "degraded",
    database: dbStatus,
    uptime: process.uptime(),
    memory: {
      free: os.freemem(),
      total: os.totalmem(),
      usage: 1 - (os.freemem() / os.totalmem())
    },
    load: os.loadavg()
  };
};

module.exports = {
  getSystemHealth
};
