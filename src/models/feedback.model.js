const mongoose = require("mongoose");

const feedbackSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    placeId: { type: String, required: true, trim: true, index: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    clicked: { type: Boolean, required: true },
    visitedDuration: { type: Number, default: 0, min: 0 },
    feedbackDate: {
      type: Date,
      required: true,
      index: true
    }
  },
  { timestamps: true }
);

feedbackSchema.index({ user: 1, placeId: 1, createdAt: -1 });
feedbackSchema.index({ user: 1, placeId: 1, feedbackDate: 1 }, { unique: true });

module.exports = mongoose.model("Feedback", feedbackSchema);
