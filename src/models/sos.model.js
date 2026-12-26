/**
 * SOS Emergency Model Schema
 * 
 * Quản lý và lưu trữ thông tin các yêu cầu cầu cứu cứu hộ khẩn cấp của du khách.
 * Hỗ trợ các trường thông tin vị trí địa lý dạng GeoJSON, thông tin danh bạ khẩn cấp,
 * và danh sách nhân viên cứu trợ đang xử lý.
 */

const mongoose = require("mongoose");

const contactSchema = new mongoose.Schema(
  {
    name: { type: String, default: "" },
    phone: { type: String, default: "" }
  },
  { _id: false }
);

const responderSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, default: "" },
    status: {
      type: String,
      enum: ["notified", "en_route", "arrived", "unavailable"],
      default: "notified"
    },
    etaMinutes: { type: Number, default: 10, min: 0 },
    updatedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const sosSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    userName: { type: String, default: "" },
    userEmail: { type: String, default: "" },
    userPhone: { type: String, default: "" },
    emergencyType: {
      type: String,
      enum: ["accident", "medical", "safety", "lost", "other"],
      default: "safety"
    },
    severity: { type: Number, required: true, min: 1, max: 5 },
    description: { type: String, default: "" },
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point"
      },
      coordinates: {
        type: [Number],
        required: true,
        validate: {
          validator: (value) => Array.isArray(value) && value.length === 2,
          message: "location.coordinates must be [lng, lat]"
        }
      }
    },
    status: {
      type: String,
      enum: ["active", "dispatching", "resolved", "cancelled"],
      default: "active",
      index: true
    },
    responders: { type: [responderSchema], default: [] },
    emergencyContacts: { type: [contactSchema], default: [] },
    cancelledReason: { type: String, default: "" },
    resolvedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null }
  },
  { timestamps: true }
);

sosSchema.index({ location: "2dsphere" });
sosSchema.index({ user: 1, createdAt: -1 });

module.exports = mongoose.model("SOS", sosSchema);
