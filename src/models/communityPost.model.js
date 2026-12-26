const mongoose = require("mongoose");

const communityCommentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },
    content: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 1000
    },
    parentId: {
      type: mongoose.Schema.Types.ObjectId,
      default: null
    },
    replyToUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },
    likes: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }],
      default: []
    }
  },
  {
    _id: true,
    timestamps: {
      createdAt: true,
      updatedAt: false
    }
  }
);

const communityPostSchema = new mongoose.Schema(
  {
    author: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    images: {
      type: [{
        type: String,
        trim: true,
        maxlength: 1000
      }],
      default: []
    },
    caption: {
      type: String,
      required: true,
      trim: true,
      minlength: 1,
      maxlength: 2000
    },
    hashtags: {
      type: [{
        type: String,
        trim: true,
        lowercase: true,
        maxlength: 80
      }],
      default: [],
      index: true
    },
    likes: {
      type: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: "User"
      }],
      default: []
    },
    comments: {
      type: [communityCommentSchema],
      default: []
    }
  },
  { timestamps: true }
);

communityPostSchema.index({ createdAt: -1 });
communityPostSchema.index({ author: 1, createdAt: -1 });
communityPostSchema.index({ hashtags: 1, createdAt: -1 });
communityPostSchema.index({ "comments.createdAt": -1 });
communityPostSchema.index({ "comments.parentId": 1 });

module.exports = mongoose.model("CommunityPost", communityPostSchema);
