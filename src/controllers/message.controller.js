const Message = require("../models/message.model");
const groupService = require("../services/group/group.service");
const responseHelper = require("../helpers/response.helper");

const getGroupMessages = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const userId = req.user._id;

    // Validates that the group exists and the user is a participant
    await groupService.getGroupDetails(groupId, userId);

    const limit = parseInt(req.query.limit) || 100;
    const before = req.query.before;

    const query = { groupId };
    if (before) {
      query.createdAt = { $lt: new Date(before) };
    }

    const messages = await Message.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    // Return in chronological order
    messages.reverse();

    return res.status(200).json(
      responseHelper.success("Lấy danh sách tin nhắn thành công", messages)
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getGroupMessages
};
