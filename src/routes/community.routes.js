const express = require("express");
const router = express.Router();

const communityController = require("../controllers/community.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const optionalAuthenticateToken = require("../middlewares/optionalAuth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");
const protectCommunityWrite = [authenticateToken, allowAppUsers];

router.get("/tags", communityController.getTags);
router.get("/posts", optionalAuthenticateToken, communityController.getPosts);
router.post("/posts", protectCommunityWrite, communityController.createPost);
router.post("/posts/:postId/like", protectCommunityWrite, communityController.likePost);
router.delete("/posts/:postId", protectCommunityWrite, communityController.deletePost);

router.post("/posts/:postId/comments", protectCommunityWrite, communityController.addPostComment);
router.post("/posts/:postId/comments/:commentId/like", protectCommunityWrite, communityController.likePostComment);
router.delete("/posts/:postId/comments/:commentId", protectCommunityWrite, communityController.deletePostComment);

module.exports = router;
