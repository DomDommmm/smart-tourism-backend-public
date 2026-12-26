const fs = require("fs");
const path = require("path");

const mongoose = require("mongoose");

const CommunityPost = require("../models/communityPost.model");
const Notification = require("../models/notification.model");
const User = require("../models/user.model");
const responseHelper = require("../helpers/response.helper");
const { PUBLIC_DIR } = require("../middlewares/upload.middleware");
const { imageQueue } = require("../workers/image.worker");

const MAX_LIMIT = 20;
const DEFAULT_LIMIT = 10;
const MAX_IMAGES_PER_POST = 6;
const MAX_COMMENT_DEPTH = 2;
const HASHTAG_PATTERN = /#([a-zA-Z0-9_À-ỹ]+)/g;

const POPULATE_POST = [
  { path: "author", select: "name avatarUrl" },
  { path: "comments.user", select: "name avatarUrl" },
  { path: "comments.replyToUser", select: "name avatarUrl" }
];

const parsePositiveInteger = (value, fallback, max = Number.MAX_SAFE_INTEGER) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return fallback;
  return Math.min(parsed, max);
};

const getPagination = (query = {}) => {
  const page = parsePositiveInteger(query.page, 1);
  const limit = parsePositiveInteger(query.limit, DEFAULT_LIMIT, MAX_LIMIT);
  return {
    page,
    limit,
    skip: (page - 1) * limit
  };
};

const getViewerId = (req) => req.user?._id?.toString?.() || null;

const normalizeText = (value) => (typeof value === "string" ? value.trim() : "");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const normalizeHashtag = (value) => {
  const text = typeof value === "string" ? value.trim().toLowerCase() : "";
  return text.replace(/^#/, "").replace(/[^\p{L}\p{N}_]/gu, "");
};

const extractHashtags = (caption = "") => {
  const tags = [];
  for (const match of caption.matchAll(HASHTAG_PATTERN)) {
    const tag = normalizeHashtag(match[1]);
    if (tag && !tags.includes(tag)) {
      tags.push(tag);
    }
  }
  return tags;
};

const parseTagsQuery = (value) => {
  const rawTags = Array.isArray(value)
    ? value.flatMap((item) => String(item).split(","))
    : String(value || "").split(",");

  return rawTags
    .map(normalizeHashtag)
    .filter(Boolean)
    .filter((tag, index, tags) => tags.indexOf(tag) === index)
    .slice(0, 10);
};

const buildPostsQuery = async (query = {}) => {
  const filter = {};
  const authorId = normalizeText(query.authorId);
  const search = normalizeText(query.search);
  const tags = parseTagsQuery(query.tags);

  if (authorId) {
    if (!mongoose.isValidObjectId(authorId)) {
      const error = new Error("authorId format is invalid");
      error.status = 400;
      throw error;
    }
    filter.author = new mongoose.Types.ObjectId(authorId);
  }

  if (tags.length > 0) {
    filter.hashtags = { $all: tags };
  }

  if (search) {
    const regex = new RegExp(escapeRegex(search), "i");
    const matchingUsers = await User.find({ name: regex }).select("_id").lean();
    const authorIds = matchingUsers.map((user) => user._id);

    filter.$or = [
      { caption: regex },
      ...(authorIds.length > 0 ? [{ author: { $in: authorIds } }] : [])
    ];
  }

  return filter;
};

const getPostsSortMode = (query = {}) => {
  const sort = normalizeText(query.sort).toLowerCase();
  return sort === "popular" ? "popular" : "latest";
};

const hasUser = (userIds = [], viewerId) => {
  if (!viewerId) return false;
  return userIds.some((userId) => userId?.toString?.() === viewerId);
};

const idsEqual = (left, right) => {
  if (!left || !right) return false;
  return left.toString() === right.toString();
};

const createNotificationSafely = async (payload) => {
  try {
    await Notification.create(payload);
  } catch (error) {
    console.error("Failed to create community notification:", error.message);
  }
};

const createNotificationsSafely = async (payloads = []) => {
  const notifications = payloads.filter(Boolean);
  if (notifications.length === 0) return;

  try {
    await Notification.insertMany(notifications, { ordered: false });
  } catch (error) {
    console.error("Failed to create community notifications:", error.message);
  }
};

const toggleUserInArray = (userIds = [], userId) => {
  const normalizedUserId = userId.toString();
  const existingIndex = userIds.findIndex((item) => item?.toString?.() === normalizedUserId);

  if (existingIndex >= 0) {
    userIds.splice(existingIndex, 1);
    return false;
  }

  userIds.push(userId);
  return true;
};

const serializeUser = (user) => {
  if (!user) return null;

  return {
    id: user._id?.toString?.() || user.id,
    name: user.name || "",
    avatarUrl: user.avatarUrl || ""
  };
};

const getImageUrls = (post) => {
  if (Array.isArray(post.images) && post.images.length > 0) {
    return post.images.filter(Boolean);
  }

  return post.image ? [post.image] : [];
};

const getCommentDepth = (comments = [], parentId) => {
  if (!parentId) return 0;

  const commentsById = new Map(
    comments.map((comment) => [comment._id?.toString?.() || comment.id?.toString?.(), comment])
  );
  let depth = 1;
  let current = commentsById.get(parentId.toString());

  while (current?.parentId) {
    depth += 1;
    current = commentsById.get(current.parentId.toString());
  }

  return depth;
};

const resolveCommentParent = (post, parentId) => {
  if (!parentId) return { parentId: null, replyToUser: null };

  const parentComment = post.comments.id(parentId);
  if (!parentComment) return { error: "Parent comment not found" };

  const parentDepth = getCommentDepth(post.comments, parentComment._id);
  if (parentDepth >= MAX_COMMENT_DEPTH) {
    return {
      parentId: parentComment.parentId || parentComment._id,
      replyToUser: parentComment.user
    };
  }

  return {
    parentId: parentComment._id,
    replyToUser: parentComment.user
  };
};

const serializeComment = (comment, viewerId) => {
  const likes = comment.likes || [];

  return {
    id: comment._id?.toString?.() || comment.id,
    user: serializeUser(comment.user),
    content: comment.content,
    parentId: comment.parentId?.toString?.() || null,
    replyToUser: serializeUser(comment.replyToUser),
    likes: likes.length,
    likeCount: likes.length,
    liked: hasUser(likes, viewerId),
    createdAt: comment.createdAt
  };
};

const serializePost = (post, viewerId) => {
  const authorProfile = serializeUser(post.author);
  const comments = post.comments || [];
  const likes = post.likes || [];
  const images = getImageUrls(post);

  return {
    id: post._id?.toString?.() || post.id,
    author: authorProfile?.name || "",
    authorProfile,
    avatar: authorProfile?.avatarUrl || "",
    images,
    image: images[0] || "",
    caption: post.caption,
    hashtags: Array.isArray(post.hashtags) ? post.hashtags : [],
    likes: likes.length,
    likeCount: likes.length,
    liked: hasUser(likes, viewerId),
    comments: comments.length,
    commentCount: comments.length,
    commentItems: comments.map((comment) => serializeComment(comment, viewerId)),
    createdAt: post.createdAt,
    updatedAt: post.updatedAt
  };
};

const validateObjectIdParam = (res, value, fieldName) => {
  if (mongoose.isValidObjectId(value)) return true;
  res.status(400).json(responseHelper.error(`${fieldName} format is invalid`));
  return false;
};

const validateCaption = (caption) => {
  if (!caption) return "caption is required";
  if (caption.length > 2000) return "caption must be at most 2000 characters";
  return null;
};

const normalizeImages = (value) => {
  if (value === undefined || value === null || value === "") return { images: [] };
  const imageValues = Array.isArray(value) ? value : [value];
  const images = [];

  for (const item of imageValues) {
    if (typeof item !== "string") {
      return { error: "images must be an array of URL strings" };
    }

    const image = item.trim();
    if (!image) continue;
    if (image.length > 1000) {
      return { error: "each image URL must be at most 1000 characters" };
    }

    try {
      const parsedUrl = new URL(image);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return { error: "each image must be a valid http(s) URL" };
      }
    } catch (_error) {
      return { error: "each image must be a valid http(s) URL" };
    }

    if (!images.includes(image)) images.push(image);
  }

  if (images.length > MAX_IMAGES_PER_POST) {
    return { error: `a post can include at most ${MAX_IMAGES_PER_POST} images` };
  }

  return { images };
};

const populatePost = (post) => post.populate(POPULATE_POST);

const isAuthorOrAdmin = (post, user) => {
  const actorId = user?._id?.toString?.();
  return Boolean(actorId && (post.author?.toString?.() === actorId || user.role === "admin"));
};

const isCommentAuthorOrAdmin = (comment, user) => {
  const actorId = user?._id?.toString?.();
  return Boolean(actorId && (comment.user?.toString?.() === actorId || user.role === "admin"));
};

const deleteLocalImages = (images = []) => {
  images.forEach((imageUrl) => {
    try {
      const parsedUrl = new URL(imageUrl);
      const marker = "/uploads/";
      const markerIndex = parsedUrl.pathname.indexOf(marker);
      if (markerIndex < 0) return;

      const relativeUploadPath = parsedUrl.pathname.slice(markerIndex + 1);
      const filePath = path.join(PUBLIC_DIR, relativeUploadPath);
      if (!filePath.startsWith(PUBLIC_DIR)) return;

      fs.rm(filePath, { force: true }, () => {});
    } catch (_error) {
      // External seed URLs are intentionally ignored here.
    }
  });
};

const getPosts = async (req, res, next) => {
  try {
    const { page, limit, skip } = getPagination(req.query);
    const filter = await buildPostsQuery(req.query);
    const sortMode = getPostsSortMode(req.query);
    const totalPromise = CommunityPost.countDocuments(filter);
    let postsPromise;

    if (sortMode === "popular") {
      postsPromise = CommunityPost.aggregate([
        { $match: filter },
        {
          $addFields: {
            likeScore: { $size: { $ifNull: ["$likes", []] } },
            commentScore: { $size: { $ifNull: ["$comments", []] } }
          }
        },
        { $sort: { likeScore: -1, commentScore: -1, createdAt: -1 } },
        { $skip: skip },
        { $limit: limit }
      ]).then((posts) => CommunityPost.populate(posts, POPULATE_POST));
    } else {
      postsPromise = CommunityPost.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate(POPULATE_POST)
        .lean();
    }

    const [posts, total] = await Promise.all([postsPromise, totalPromise]);

    return res.status(200).json(
      responseHelper.paginated(
        "Community posts retrieved",
        posts.map((post) => serializePost(post, getViewerId(req))),
        total,
        page,
        limit
      )
    );
  } catch (error) {
    next(error);
  }
};

const getTags = async (_req, res, next) => {
  try {
    const tags = await CommunityPost.aggregate([
      { $unwind: "$hashtags" },
      {
        $group: {
          _id: "$hashtags",
          count: { $sum: 1 }
        }
      },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 20 },
      {
        $project: {
          _id: 0,
          tag: "$_id",
          count: 1
        }
      }
    ]);

    return res.status(200).json(
      responseHelper.success("Community tags retrieved", tags)
    );
  } catch (error) {
    next(error);
  }
};

const createPost = async (req, res, next) => {
  try {
    const caption = normalizeText(req.body.caption);
    const captionError = validateCaption(caption);
    if (captionError) {
      return res.status(400).json(responseHelper.error(captionError));
    }

    const normalizedImages = normalizeImages(req.body.images ?? req.body.image);
    if (normalizedImages.error) {
      return res.status(400).json(responseHelper.error(normalizedImages.error));
    }

    const post = await CommunityPost.create({
      author: req.user._id,
      images: normalizedImages.images,
      caption,
      hashtags: extractHashtags(caption)
    });

    // Dispatch background job to process images and upload to Firebase
    if (normalizedImages.images.length > 0) {
      const localUrls = normalizedImages.images.filter(url => url.includes("/uploads/"));
      if (localUrls.length > 0) {
        imageQueue.add({
          postId: post._id,
          localUrls
        }).catch(err => {
          console.error("Failed to add image processing job:", err);
        });
      }
    }

    await populatePost(post);

    return res.status(201).json(
      responseHelper.success("Community post created", serializePost(post, getViewerId(req)))
    );
  } catch (error) {
    next(error);
  }
};

const likePost = async (req, res, next) => {
  try {
    if (!validateObjectIdParam(res, req.params.postId, "postId")) return;

    const post = await CommunityPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json(responseHelper.error("Community post not found"));
    }

    const liked = toggleUserInArray(post.likes, req.user._id);
    await post.save();

    if (liked && !idsEqual(post.author, req.user._id)) {
      await createNotificationSafely({
        userId: post.author,
        type: "system",
        title: "New post like",
        message: `${req.user.name || "A traveler"} liked your community post.`,
        relatedEntityId: post._id,
        metadata: {
          event: "post_like",
          postId: post._id.toString(),
          actorId: req.user._id.toString()
        }
      });
    }

    await populatePost(post);

    return res.status(200).json(
      responseHelper.success(liked ? "Community post liked" : "Community post unliked", serializePost(post, getViewerId(req)))
    );
  } catch (error) {
    next(error);
  }
};

const deletePost = async (req, res, next) => {
  try {
    if (!validateObjectIdParam(res, req.params.postId, "postId")) return;

    const post = await CommunityPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json(responseHelper.error("Community post not found"));
    }

    if (!isAuthorOrAdmin(post, req.user)) {
      return res.status(403).json(responseHelper.error("Only the post author can delete this post"));
    }

    const postId = post._id.toString();
    const images = getImageUrls(post);
    await CommunityPost.deleteOne({ _id: post._id });
    deleteLocalImages(images);

    return res.status(200).json(
      responseHelper.success("Community post deleted", { id: postId })
    );
  } catch (error) {
    next(error);
  }
};

const addPostComment = async (req, res, next) => {
  try {
    if (!validateObjectIdParam(res, req.params.postId, "postId")) return;

    const content = normalizeText(req.body.content);
    if (!content) {
      return res.status(400).json(responseHelper.error("content is required"));
    }
    if (content.length > 1000) {
      return res.status(400).json(responseHelper.error("content must be at most 1000 characters"));
    }

    const parentId = normalizeText(req.body.parentId);
    if (parentId && !validateObjectIdParam(res, parentId, "parentId")) return;

    const post = await CommunityPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json(responseHelper.error("Community post not found"));
    }

    const parent = resolveCommentParent(post, parentId || null);
    if (parent.error) {
      return res.status(404).json(responseHelper.error(parent.error));
    }

    post.comments.push({
      user: req.user._id,
      content,
      parentId: parent.parentId,
      replyToUser: parent.replyToUser
    });
    await post.save();

    const recipientIds = [...new Set([
      post.author?.toString?.(),
      parent.replyToUser?.toString?.()
    ].filter(Boolean))].filter((userId) => !idsEqual(userId, req.user._id));

    await createNotificationsSafely(recipientIds.map((userId) => ({
      userId,
      type: "system",
      title: "New comment",
      message: `${req.user.name || "A traveler"} commented on a community post.`,
      relatedEntityId: post._id,
      metadata: {
        event: "post_comment",
        postId: post._id.toString(),
        actorId: req.user._id.toString()
      }
    })));

    await populatePost(post);

    return res.status(201).json(
      responseHelper.success("Community comment added", serializePost(post, getViewerId(req)))
    );
  } catch (error) {
    next(error);
  }
};

const likePostComment = async (req, res, next) => {
  try {
    if (!validateObjectIdParam(res, req.params.postId, "postId")) return;
    if (!validateObjectIdParam(res, req.params.commentId, "commentId")) return;

    const post = await CommunityPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json(responseHelper.error("Community post not found"));
    }

    const comment = post.comments.id(req.params.commentId);
    if (!comment) {
      return res.status(404).json(responseHelper.error("Community comment not found"));
    }

    const liked = toggleUserInArray(comment.likes, req.user._id);
    await post.save();

    if (liked && !idsEqual(comment.user, req.user._id)) {
      await createNotificationSafely({
        userId: comment.user,
        type: "system",
        title: "New comment like",
        message: `${req.user.name || "A traveler"} liked your comment.`,
        relatedEntityId: post._id,
        metadata: {
          event: "comment_like",
          postId: post._id.toString(),
          commentId: comment._id.toString(),
          actorId: req.user._id.toString()
        }
      });
    }

    await populatePost(post);

    return res.status(200).json(
      responseHelper.success(
        liked ? "Community comment liked" : "Community comment like removed",
        serializePost(post, getViewerId(req))
      )
    );
  } catch (error) {
    next(error);
  }
};

const deletePostComment = async (req, res, next) => {
  try {
    if (!validateObjectIdParam(res, req.params.postId, "postId")) return;
    if (!validateObjectIdParam(res, req.params.commentId, "commentId")) return;

    const post = await CommunityPost.findById(req.params.postId);
    if (!post) {
      return res.status(404).json(responseHelper.error("Community post not found"));
    }

    const comment = post.comments.id(req.params.commentId);
    if (!comment) {
      return res.status(404).json(responseHelper.error("Community comment not found"));
    }

    if (!isCommentAuthorOrAdmin(comment, req.user)) {
      return res.status(403).json(responseHelper.error("Only the comment author can delete this comment"));
    }

    const commentId = comment._id.toString();
    post.comments = post.comments.filter((item) => (
      item._id.toString() !== commentId &&
      item.parentId?.toString?.() !== commentId
    ));
    await post.save();
    await populatePost(post);

    return res.status(200).json(
      responseHelper.success("Community comment deleted", serializePost(post, getViewerId(req)))
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getPosts,
  getTags,
  createPost,
  likePost,
  deletePost,
  addPostComment,
  likePostComment,
  deletePostComment
};
