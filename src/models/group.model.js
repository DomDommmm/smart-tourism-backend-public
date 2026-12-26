const mongoose = require("mongoose");

const GROUP_STATUS = ["Live", "Archived"];
const locationSchema = new mongoose.Schema(
  {
    lat: { type: Number, min: -90, max: 90, default: null },
    lng: { type: Number, min: -180, max: 180, default: null },
    updatedAt: { type: Date, default: null }
  },
  { _id: false }
);

const groupParticipantSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    name: { type: String, trim: true, default: "" },
    location: { type: locationSchema, default: () => ({}) },
    accuracy: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
      validate: {
        validator: (value) => (
          value === null ||
          value === undefined ||
          (typeof value === "number" && Number.isFinite(value) && value >= 0) ||
          ["weak", "medium", "strong"].includes(value)
        ),
        message: "accuracy must be a non-negative number in meters, or one of 'weak', 'medium', 'strong'"
      }
    },
    battery: { type: String, trim: true, maxlength: 20, default: null },
    isGhost: { type: Boolean, default: false },
    lastSeen: { type: Date, default: null },
    joinedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const groupSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 3,
      maxlength: 100
    },
    inviteCode: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      index: true
    },
    status: {
      type: String,
      enum: GROUP_STATUS,
      default: "Live",
      index: true
    },
    owner: {
      type: groupParticipantSchema,
      required: true
    },
    hostMembers: {
      type: [groupParticipantSchema],
      default: []
    },
    groupMembers: {
      type: [groupParticipantSchema],
      default: []
    }
  },
  { timestamps: true }
);

groupSchema.index({ "owner.userId": 1 });
groupSchema.index({ "hostMembers.userId": 1 });
groupSchema.index({ "groupMembers.userId": 1 });
groupSchema.index({ "owner.userId": 1, status: 1, updatedAt: -1 });
groupSchema.index({ "hostMembers.userId": 1, status: 1, updatedAt: -1 });
groupSchema.index({ "groupMembers.userId": 1, status: 1, updatedAt: -1 });

const dedupeParticipants = (participants, seen) => {
  return (participants || []).filter((participant) => {
    if (!participant.userId) return false;

    const userId = participant.userId.toString();
    if (seen.has(userId)) return false;

    seen.add(userId);
    return true;
  });
};

groupSchema.pre("validate", function enforceParticipantInvariants(next) {
  if (!this.owner?.userId) return next();

  const seen = new Set([this.owner.userId.toString()]);
  this.hostMembers = dedupeParticipants(this.hostMembers, seen);
  this.groupMembers = dedupeParticipants(this.groupMembers, seen);

  next();
});

module.exports = mongoose.model("Group", groupSchema);
