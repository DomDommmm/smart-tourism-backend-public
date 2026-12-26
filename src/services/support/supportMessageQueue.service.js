const crypto = require("crypto");
const mongoose = require("mongoose");

const queueService = require("../queue/queue.service");
const supportService = require("./support.service");
const SupportConversation = require("../../models/supportConversation.model");

const SUPPORT_MESSAGE_QUEUE = "support-messages";
const MAX_CONVERSATION_MESSAGES = 100;
const DEFAULT_ENQUEUE_TIMEOUT_MS = 2500;

const createError = (status, message, code) => {
  const error = new Error(message);
  error.status = status;
  if (code) error.code = code;
  return error;
};

const getRequestId = (payload = {}) => {
  if (typeof payload.requestId === "string" && payload.requestId.trim()) {
    return payload.requestId.trim();
  }

  return crypto
    .createHash("sha256")
    .update([
      payload.conversationId,
      payload.sender,
      payload.createdAt,
      payload.message
    ].map((value) => String(value ?? "")).join(":"))
    .digest("hex");
};

const getConversationOrThrow = async (conversationId) => {
  const conversation = await SupportConversation.findById(conversationId);
  if (!conversation) {
    throw createError(404, "Support conversation not found", "CONVERSATION_NOT_FOUND");
  }
  if (conversation.status !== "open") {
    throw createError(409, "Support conversation is closed", "CONVERSATION_CLOSED");
  }
  return conversation;
};

const appendMessageOnce = async ({ conversationId, messageData, idempotencyField }) => {
  const requestId = messageData[idempotencyField];
  const conversation = await SupportConversation.findOneAndUpdate(
    {
      _id: conversationId,
      status: "open",
      [`messages.${idempotencyField}`]: { $ne: requestId }
    },
    {
      $push: {
        messages: {
          $each: [messageData],
          $slice: -MAX_CONVERSATION_MESSAGES
        }
      },
      $set: { lastMessageAt: messageData.createdAt }
    },
    { new: true, runValidators: true }
  );

  return conversation || getConversationOrThrow(conversationId);
};

const hasAssistantReply = (conversation, requestId) => (
  conversation.messages.some((item) => item.inReplyTo === requestId)
);

const buildHistory = (conversation, requestId) => (
  conversation.messages
    .filter((item) => item.requestId !== requestId)
    .map((item) => ({
      sender: item.sender,
      message: item.message
    }))
);

const processSupportMessage = async (payload = {}) => {
  const conversationId = String(payload.conversationId || "");
  const sender = payload.sender;
  if (!mongoose.isValidObjectId(conversationId)) {
    throw createError(400, "conversationId format is invalid", "INVALID_CONVERSATION_ID");
  }
  if (!["user", "admin"].includes(sender)) {
    throw createError(400, "sender must be user or admin", "INVALID_SUPPORT_SENDER");
  }
  const message = supportService.validateMessage(payload.message);
  const requestId = getRequestId(payload);
  const parsedDate = new Date(payload.createdAt || Date.now());
  const createdAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

  let conversation = await appendMessageOnce({
    conversationId,
    idempotencyField: "requestId",
    messageData: {
      sender,
      message,
      requestId,
      createdAt
    }
  });

  const requiresAiReply = conversation.channel === "chatbot" && sender === "user";
  if (!requiresAiReply || hasAssistantReply(conversation, requestId)) {
    return conversation;
  }

  const { reply, sources } = await supportService.generateReply({
    history: buildHistory(conversation, requestId),
    message
  });

  conversation = await appendMessageOnce({
    conversationId,
    idempotencyField: "inReplyTo",
    messageData: {
      sender: "assistant",
      message: reply,
      sources,
      inReplyTo: requestId,
      createdAt: new Date()
    }
  });

  return conversation;
};

const addJobWithTimeout = async (payload) => {
  const configuredTimeout = Number(
    process.env.SUPPORT_QUEUE_ENQUEUE_TIMEOUT_MS || DEFAULT_ENQUEUE_TIMEOUT_MS
  );
  const timeoutMs = Number.isFinite(configuredTimeout)
    ? Math.max(250, configuredTimeout)
    : DEFAULT_ENQUEUE_TIMEOUT_MS;
  let timeoutId;

  try {
    return await Promise.race([
      queueService.addJob(
        SUPPORT_MESSAGE_QUEUE,
        payload,
        {
          attempts: 5,
          backoff: {
            type: "exponential",
            delay: 1000
          },
          removeOnComplete: 200,
          removeOnFail: 100
        }
      ),
      new Promise((_, reject) => {
        timeoutId = setTimeout(() => {
          reject(createError(503, "Support queue is unavailable", "SUPPORT_QUEUE_TIMEOUT"));
        }, timeoutMs);
      })
    ]);
  } finally {
    clearTimeout(timeoutId);
  }
};

const enqueueSupportMessage = async ({ conversationId, sender, message }) => {
  const payload = {
    conversationId: conversationId.toString(),
    sender,
    message,
    requestId: crypto.randomUUID(),
    createdAt: new Date().toISOString()
  };

  if (queueService.isAvailable()) {
    try {
      const job = await addJobWithTimeout(payload);
      return {
        queued: true,
        queueName: SUPPORT_MESSAGE_QUEUE,
        jobId: job.jobId,
        requestId: payload.requestId
      };
    } catch (error) {
      console.warn(`[Support Queue] Falling back to direct processing: ${error.message}`);
    }
  }

  const conversation = await processSupportMessage(payload);
  return {
    queued: false,
    queueName: SUPPORT_MESSAGE_QUEUE,
    requestId: payload.requestId,
    conversation
  };
};

const processSupportMessageJob = async (jobData) => {
  const conversation = await processSupportMessage(jobData);
  return {
    conversationId: conversation._id.toString(),
    messageCount: conversation.messages.length,
    lastMessageAt: conversation.lastMessageAt,
    requestId: getRequestId(jobData)
  };
};

module.exports = {
  SUPPORT_MESSAGE_QUEUE,
  appendSupportMessage: processSupportMessage,
  enqueueSupportMessage,
  getRequestId,
  processSupportMessage,
  processSupportMessageJob
};
