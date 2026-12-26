const mongoose = require("mongoose");

const Notification = require("../models/notification.model");
const responseHelper = require("../helpers/response.helper");

const parseListOptions = (query = {}) => {
  const limit = Number(query.limit ?? 20);
  const offset = Number(query.offset ?? 0);

  if (!Number.isInteger(limit) || limit <= 0 || limit > 50) {
    return { error: "limit must be an integer between 1 and 50" };
  }

  if (!Number.isInteger(offset) || offset < 0) {
    return { error: "offset must be an integer greater than or equal to 0" };
  }

  return { limit, offset };
};

const getNotifications = async (req, res, next) => {
  try {
    const options = parseListOptions(req.query);

    if (options.error) {
      return res.status(400).json(responseHelper.error(options.error));
    }

    const query = { userId: req.user._id };
    const [notifications, unreadCount, totalRecords] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1 })
        .skip(options.offset)
        .limit(options.limit)
        .lean(),
      Notification.countDocuments({ ...query, isRead: false }),
      Notification.countDocuments(query)
    ]);

    return res.status(200).json(
      responseHelper.success("Notifications retrieved successfully", {
        notifications,
        unreadCount,
        pagination: {
          limit: options.limit,
          offset: options.offset,
          totalRecords,
          hasMore: options.offset + options.limit < totalRecords
        }
      })
    );
  } catch (error) {
    next(error);
  }
};

const markNotificationRead = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json(responseHelper.error("notification id format is invalid"));
    }

    const notification = await Notification.findOneAndUpdate(
      { _id: id, userId: req.user._id },
      { isRead: true },
      { new: true }
    );

    if (!notification) {
      return res.status(404).json(responseHelper.error("Notification not found"));
    }

    return res.status(200).json(
      responseHelper.success("Notification marked as read", notification)
    );
  } catch (error) {
    next(error);
  }
};

const markAllNotificationsRead = async (req, res, next) => {
  try {
    const result = await Notification.updateMany(
      { userId: req.user._id, isRead: false },
      { isRead: true }
    );

    return res.status(200).json(
      responseHelper.success("All notifications marked as read", {
        modifiedCount: result.modifiedCount || 0
      })
    );
  } catch (error) {
    next(error);
  }
};

const deleteAllNotifications = async (req, res, next) => {
  try {
    const result = await Notification.deleteMany({ userId: req.user._id });

    return res.status(200).json(
      responseHelper.success("Notifications deleted successfully", {
        deletedCount: result.deletedCount || 0
      })
    );
  } catch (error) {
    next(error);
  }
};

const createTestNotification = async (req, res, next) => {
  try {
    const title = typeof req.body.title === "string" && req.body.title.trim()
      ? req.body.title.trim().slice(0, 120)
      : "Test notification";
    const message = typeof req.body.message === "string" && req.body.message.trim()
      ? req.body.message.trim().slice(0, 500)
      : "This is a test notification from SmartPlace AI.";

    const notification = await Notification.create({
      userId: req.user._id,
      type: "system",
      title,
      message,
      metadata: {
        source: typeof req.body.source === "string" ? req.body.source.trim().slice(0, 80) : "settings-test-button"
      }
    });

    return res.status(201).json(
      responseHelper.success("Test notification created", notification)
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteAllNotifications,
  createTestNotification
};
