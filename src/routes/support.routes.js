const express = require("express");
const router = express.Router();

const supportController = require("../controllers/support.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const { supportLimiter } = require("../middlewares/rateLimit.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

router.use(authenticateToken, allowAppUsers);

router.get("/health", supportController.getHealth);

router.post("/conversations", supportLimiter, supportController.createConversation);
router.get("/conversations", supportController.listConversations);
router.get("/conversations/:conversationId", supportController.getConversation);
router.post("/conversations/:conversationId/messages", supportLimiter, supportController.addMessage);
router.post("/conversations/:conversationId/close", supportController.closeConversation);

module.exports = router;
