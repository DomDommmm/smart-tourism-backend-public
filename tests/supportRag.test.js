const test = require("node:test");
const assert = require("node:assert/strict");

const { chunkMarkdown, cosineSimilarity } = require("../src/services/rag/supportRag.service");
const supportService = require("../src/services/support/support.service");
const supportMessageQueue = require("../src/services/support/supportMessageQueue.service");
const ollamaSupportService = require("../src/services/ai/ollamaSupport.service");
const SupportConversation = require("../src/models/supportConversation.model");

const {
  buildChatMessages,
  ensureUserFacingReply,
  findTechnicalSupportTerms,
  validateMessage
} = supportService;

test("chunkMarkdown creates deterministic section-aware chunks", () => {
  const markdown = `# Guide\n\nGeneral text.\n\n## GPS\n\nRefresh GPS from the dashboard.\n\n## Payments\n\nUse the VNPay return page.`;
  const first = chunkMarkdown(markdown, "guide.md", { maxLength: 80, overlap: 10 });
  const second = chunkMarkdown(markdown, "guide.md", { maxLength: 80, overlap: 10 });

  assert.ok(first.length >= 3);
  assert.deepEqual(first, second);
  assert.ok(first.some((chunk) => chunk.title === "GPS"));
  assert.ok(first.every((chunk) => chunk.key.length === 64));
});

test("cosineSimilarity ranks aligned vectors above unrelated vectors", () => {
  assert.equal(cosineSimilarity([1, 0], [1, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], []), -1);
});

test("validateMessage trims valid input and rejects invalid input", () => {
  assert.equal(validateMessage("  How do I refresh GPS?  "), "How do I refresh GPS?");
  assert.throws(() => validateMessage("   "), /cannot be empty/);
  assert.throws(() => validateMessage("a".repeat(8001)), /8000 characters/);
  assert.throws(() => validateMessage({}), /must be a string/);
});

test("buildChatMessages maps prior bot and admin replies to assistant history", () => {
  const messages = buildChatMessages({
    history: [
      { sender: "user", message: "First question" },
      { sender: "bot", message: "Legacy bot answer" },
      { sender: "admin", message: "Admin clarification" }
    ],
    message: "Follow-up question",
    chunks: []
  });

  assert.deepEqual(messages.slice(1).map((item) => item.role), [
    "user",
    "assistant",
    "assistant",
    "user"
  ]);
  assert.match(messages[0].content, /end user/i);
  assert.match(messages[0].content, /Never ask the user to run code or terminal commands/i);
});

test("support queue rejects malformed worker payloads before database access", async () => {
  await assert.rejects(
    supportMessageQueue.processSupportMessage({
      conversationId: "not-an-object-id",
      sender: "user",
      message: "Hello"
    }),
    /conversationId format is invalid/
  );

  await assert.rejects(
    supportMessageQueue.processSupportMessage({
      conversationId: "507f1f77bcf86cd799439011",
      sender: "bot",
      message: "Hello"
    }),
    /sender must be user or admin/
  );
});

test("technical support terms are detected in end-user answers", () => {
  const terms = findTechnicalSupportTerms(
    "Run npm in the backend and inspect MongoDB at localhost:3000."
  );
  assert.ok(terms.includes("npm"));
  assert.ok(terms.includes("database"));
  assert.ok(terms.includes("application internals"));
  assert.ok(terms.includes("developer API"));
});

test("user-facing guard leaves a safe answer unchanged", async () => {
  const answer = "Refresh GPS, clear the selected filters, and try a broader search.";
  assert.equal(
    await ensureUserFacingReply({ reply: answer, message: "No places are shown" }),
    answer
  );
});

test("user-facing guard falls back safely when a rewrite remains technical", async () => {
  const originalChat = ollamaSupportService.chat;
  ollamaSupportService.chat = async () => "Run npm and inspect MongoDB.";

  try {
    const answer = await ensureUserFacingReply({
      reply: "Run npm run seed in the backend.",
      message: "Tôi không tìm thấy địa điểm"
    });
    assert.equal(findTechnicalSupportTerms(answer).length, 0);
    assert.match(answer, /ảnh chụp màn hình/i);
  } finally {
    ollamaSupportService.chat = originalChat;
  }
});

test("support queue uses RAG generation once and remains idempotent on retry", async () => {
  const originalFindById = SupportConversation.findById;
  const originalFindOneAndUpdate = SupportConversation.findOneAndUpdate;
  const originalGenerateReply = supportService.generateReply;
  const state = {
    _id: { toString: () => "507f1f77bcf86cd799439011" },
    channel: "chatbot",
    status: "open",
    messages: [],
    lastMessageAt: new Date()
  };
  let generateCalls = 0;

  SupportConversation.findById = async () => state;
  SupportConversation.findOneAndUpdate = async (_query, update) => {
    const nextMessage = update.$push.messages.$each[0];
    const idempotencyField = nextMessage.requestId ? "requestId" : "inReplyTo";
    const alreadyExists = state.messages.some(
      (item) => item[idempotencyField] === nextMessage[idempotencyField]
    );
    if (!alreadyExists) state.messages.push(nextMessage);
    state.lastMessageAt = update.$set.lastMessageAt;
    return state;
  };
  supportService.generateReply = async () => {
    generateCalls += 1;
    return {
      reply: "RAG answer",
      sources: [{ key: "gps", title: "GPS", source: "guide.md", score: 0.9 }]
    };
  };

  const payload = {
    conversationId: "507f1f77bcf86cd799439011",
    sender: "user",
    message: "How do I refresh GPS?",
    requestId: "request-1",
    createdAt: new Date().toISOString()
  };

  try {
    await supportMessageQueue.processSupportMessage(payload);
    await supportMessageQueue.processSupportMessage(payload);

    assert.equal(generateCalls, 1);
    assert.equal(state.messages.length, 2);
    assert.equal(state.messages[0].sender, "user");
    assert.equal(state.messages[1].sender, "assistant");
    assert.equal(state.messages[1].message, "RAG answer");
    assert.equal(state.messages[1].sources[0].title, "GPS");
  } finally {
    SupportConversation.findById = originalFindById;
    SupportConversation.findOneAndUpdate = originalFindOneAndUpdate;
    supportService.generateReply = originalGenerateReply;
  }
});
