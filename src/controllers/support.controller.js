const mongoose = require("mongoose");

const SupportConversation = require("../models/supportConversation.model");
const supportMessageQueue = require("../services/support/supportMessageQueue.service");
const responseHelper = require("../helpers/response.helper");
const aiProvider = require("../services/ai/supportProvider");
const supportRagService = require("../services/rag/supportRag.service");

const CHANNELS = ["admin", "chatbot"];
const MAX_MESSAGE_LENGTH = 8000;

const createError = (status, message) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const normalizeMessage = (value) => {
  const message = typeof value === "string" ? value.trim() : "";
  if (!message) return { error: "message is required" };
  if (message.length > MAX_MESSAGE_LENGTH) {
    return { error: `message must be at most ${MAX_MESSAGE_LENGTH} characters` };
  }
  return { message };
};

const normalizeChannel = (value) => {
  const channel = typeof value === "string" ? value.trim().toLowerCase() : "admin";
  return CHANNELS.includes(channel) ? channel : null;
};

const serializeConversation = (conversation) => {
  const plainConversation = typeof conversation.toObject === "function"
    ? conversation.toObject()
    : conversation;

  return {
    ...plainConversation,
    id: plainConversation._id?.toString?.() || plainConversation.id,
    user: plainConversation.user?.toString?.() || plainConversation.user
  };
};

const getConversationForViewer = async (conversationId, viewer) => {
  if (!mongoose.isValidObjectId(conversationId)) {
    throw createError(400, "conversationId format is invalid");
  }

  const query = viewer.role === "admin"
    ? { _id: conversationId }
    : { _id: conversationId, user: viewer._id };

  const conversation = await SupportConversation.findOne(query);
  if (!conversation) {
    throw createError(404, "Support conversation not found");
  }

  return conversation;
};

const createConversation = async (req, res, next) => {
  try {
    const channel = normalizeChannel(req.body.channel);
    if (!channel) {
      return res.status(400).json(responseHelper.error("channel must be one of: admin, chatbot"));
    }

    const normalized = normalizeMessage(req.body.message);
    if (normalized.error) {
      return res.status(400).json(responseHelper.error(normalized.error));
    }

    const conversation = await SupportConversation.create({
      user: req.user._id,
      channel,
      messages: [],
      lastMessageAt: new Date()
    });
    const messageResult = await supportMessageQueue.enqueueSupportMessage({
      conversationId: conversation._id,
      sender: "user",
      message: normalized.message
    });

    return res.status(messageResult.queued ? 202 : 201).json(
      responseHelper.success("Support conversation created", {
        conversation: serializeConversation(messageResult.conversation || conversation),
        messageQueue: {
          queued: messageResult.queued,
          queueName: messageResult.queueName,
          jobId: messageResult.jobId || null
        }
      })
    );
  } catch (error) {
    next(error);
  }
};

const listConversations = async (req, res, next) => {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit || 20), 1), 50);
    const query = req.user.role === "admin" ? {} : { user: req.user._id };
    const conversations = await SupportConversation.find(query)
      .sort({ lastMessageAt: -1 })
      .limit(limit)
      .lean();

    return res.status(200).json(
      responseHelper.success("Support conversations retrieved", conversations.map(serializeConversation), {
        total: conversations.length
      })
    );
  } catch (error) {
    next(error);
  }
};

const getConversation = async (req, res, next) => {
  try {
    const conversation = await getConversationForViewer(req.params.conversationId, req.user);

    return res.status(200).json(
      responseHelper.success("Support conversation retrieved", serializeConversation(conversation))
    );
  } catch (error) {
    next(error);
  }
};

const addMessage = async (req, res, next) => {
  try {
    const normalized = normalizeMessage(req.body.message);
    if (normalized.error) {
      return res.status(400).json(responseHelper.error(normalized.error));
    }

    const conversation = await getConversationForViewer(req.params.conversationId, req.user);
    if (conversation.status !== "open") {
      return res.status(409).json(responseHelper.error("Support conversation is closed"));
    }

    const sender = req.user.role === "admin" ? "admin" : "user";
    const messageResult = await supportMessageQueue.enqueueSupportMessage({
      conversationId: conversation._id,
      sender,
      message: normalized.message
    });

    return res.status(messageResult.queued ? 202 : 200).json(
      responseHelper.success("Support message accepted", {
        conversation: serializeConversation(messageResult.conversation || conversation),
        messageQueue: {
          queued: messageResult.queued,
          queueName: messageResult.queueName,
          jobId: messageResult.jobId || null
        }
      })
    );
  } catch (error) {
    next(error);
  }
};

const closeConversation = async (req, res, next) => {
  try {
    const conversation = await getConversationForViewer(req.params.conversationId, req.user);
    conversation.status = "closed";
    await conversation.save();

    return res.status(200).json(
      responseHelper.success("Support conversation closed", serializeConversation(conversation))
    );
  } catch (error) {
    next(error);
  }
};

const getHealth = async (_req, res, next) => {
  try {
    const [aiStatus, knowledgeBase] = await Promise.all([
      aiProvider.getStatus(),
      supportRagService.getKnowledgeStatus()
    ]);
    return res.status(200).json(
      responseHelper.success("Support service status", {
        ready: aiStatus.available && aiStatus.chatModelInstalled && aiStatus.embeddingModelInstalled && knowledgeBase.ready,
        ai: aiStatus,
        knowledgeBase
      })
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createConversation,
  listConversations,
  getConversation,
  addMessage,
  closeConversation,
  getHealth
};
