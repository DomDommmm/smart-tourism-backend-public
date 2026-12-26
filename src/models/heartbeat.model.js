const mongoose = require("mongoose");

const heartbeatSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    lat: { type: Number, required: true, min: -90, max: 90 },
    lng: { type: Number, required: true, min: -180, max: 180 },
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
    address: { type: String, trim: true, default: "" },
    speed: { type: Number, default: 0, min: 0 },
    accuracy: { type: Number, default: 0, min: 0 },
    isMoving: { type: Boolean, default: false },
    riskLevel: {
      type: String,
      enum: ["normal", "high_speed", "stale_location"],
      default: "normal"
    },
    recordedAt: { type: Date, default: Date.now, index: true }
  },
  { timestamps: true }
);

heartbeatSchema.pre("validate", function syncGeoJson(next) {
  if (
    (!this.location || !this.location.coordinates || this.location.coordinates.length !== 2) &&
    this.lng !== undefined &&
    this.lat !== undefined
  ) {
    this.location = {
      type: "Point",
      coordinates: [this.lng, this.lat]
    };
  }

  if (this.location?.coordinates?.length === 2) {
    this.lng = this.location.coordinates[0];
    this.lat = this.location.coordinates[1];
  }

  next();
});

heartbeatSchema.index({ location: "2dsphere" });
heartbeatSchema.index({ user: 1, recordedAt: -1 });

module.exports = mongoose.model("Heartbeat", heartbeatSchema);
