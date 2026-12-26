const express = require("express");
const router = express.Router();

const groupController = require("../controllers/group.controller");
const messageController = require("../controllers/message.controller");
const authenticateToken = require("../middlewares/auth.middleware");
const { authorizeRoles } = require("../middlewares/authorization.middleware");
const {
  heartbeatLimiter,
  groupLimiter,
  groupCodeResetLimiter
} = require("../middlewares/rateLimit.middleware");

const allowAppUsers = authorizeRoles("user", "plus", "premium", "admin");

router.use(authenticateToken, allowAppUsers);

router.post("/", groupLimiter, groupController.createGroup);
router.post("/join", groupLimiter, groupController.joinGroup);
router.get("/", groupController.listMyGroups);
router.get("/:groupId", groupController.getGroupDetails);
router.put("/:groupId", groupController.updateGroup);
router.put("/:groupId/location", heartbeatLimiter, groupController.updateLocation);
router.post("/:groupId/leave", groupController.leaveGroup);
router.delete("/:groupId/members/:userId", groupController.removeMember);
router.put("/:groupId/host", groupController.transferHost);
router.post("/:groupId/code/reset", groupCodeResetLimiter, groupController.resetInviteCode);
router.post("/:groupId/share-place", groupController.sharePlace);
router.delete("/:groupId", groupController.deleteGroup);
router.get("/:groupId/messages", messageController.getGroupMessages);

module.exports = router;
