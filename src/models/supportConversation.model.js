const mongoose = require("mongoose");

const sourceSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, trim: true },
    title: { type: String, required: true, trim: true },
    source: { type: String, required: true, trim: true },
    score: { type: Number, min: -1, max: 1 }
  },
  { _id: false }
);

const supportMessageSchema = new mongoose.Schema(
  {
    sender: {
      type: String,
      enum: ["user", "admin", "assistant", "bot"],
      required: true
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 8000
    },
    sources: { type: [sourceSchema], default: [] },
    requestId: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null
    },
    inReplyTo: {
      type: String,
      trim: true,
      maxlength: 64,
      default: null
    },
    createdAt: {
      type: Date,
      default: Date.now
    }
  },
  { _id: false }
);

const supportConversationSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    channel: {
      type: String,
      enum: ["admin", "chatbot"],
      required: true,
      index: true
    },
    status: {
      type: String,
      enum: ["open", "closed"],
      default: "open",
      index: true
    },
    messages: {
      type: [supportMessageSchema],
      default: [],
      validate: {
        validator: (messages) => messages.length <= 100,
        message: "A support conversation cannot contain more than 100 messages"
      }
    },
    lastMessageAt: {
      type: Date,
      default: Date.now,
      index: true
    }
  },
  {
    timestamps: true,
    toJSON: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    },
    toObject: {
      transform: (_doc, ret) => {
        ret.id = ret._id.toString();
        delete ret._id;
        delete ret.__v;
        return ret;
      }
    }
  }
);

supportConversationSchema.index({ user: 1, channel: 1, status: 1, lastMessageAt: -1 });

module.exports = mongoose.model("SupportConversation", supportConversationSchema);
