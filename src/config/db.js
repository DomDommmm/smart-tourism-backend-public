const mongoose = require("mongoose");

const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_URI);
    console.log("✅ MongoDB connected successfully");
  } catch (error) {
    console.warn("⚠️  DB connection failed:", error.message);
    console.warn("⚠️  Database-backed APIs will fail until MongoDB is available");
    // Continue running so public health/debug endpoints can still respond.
    // process.exit(1);
  }
};

module.exports = connectDB;
