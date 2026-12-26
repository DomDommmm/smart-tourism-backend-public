const crypto = require("crypto");

const SupportKnowledgeChunk = require("../../models/supportKnowledgeChunk.model");
const aiProvider = require("../ai/supportProvider");

const DEFAULT_CHUNK_SIZE = 1200;
const DEFAULT_CHUNK_OVERLAP = 180;

const normalizeWhitespace = (value = "") => String(value)
  .replace(/\r\n/g, "\n")
  .replace(/[ \t]+/g, " ")
  .replace(/\n{3,}/g, "\n\n")
  .trim();

const splitLongText = (text, maxLength, overlap) => {
  const chunks = [];
  let cursor = 0;

  while (cursor < text.length) {
    let end = Math.min(cursor + maxLength, text.length);

    if (end < text.length) {
      const paragraphBreak = text.lastIndexOf("\n\n", end);
      const sentenceBreak = text.lastIndexOf(". ", end);
      const preferredBreak = Math.max(paragraphBreak, sentenceBreak);
      if (preferredBreak > cursor + Math.floor(maxLength * 0.55)) {
        end = preferredBreak + (preferredBreak === sentenceBreak ? 1 : 0);
      }
    }

    const chunk = text.slice(cursor, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= text.length) break;
    cursor = Math.max(cursor + 1, end - overlap);
  }

  return chunks;
};

const chunkMarkdown = (markdown, source, options = {}) => {
  const maxLength = Number(options.maxLength || DEFAULT_CHUNK_SIZE);
  const overlap = Math.min(Number(options.overlap || DEFAULT_CHUNK_OVERLAP), maxLength - 1);
  const normalized = normalizeWhitespace(markdown);
  const lines = normalized.split("\n");
  const sections = [];
  let currentTitle = "General";
  let currentLines = [];

  const flushSection = () => {
    const content = normalizeWhitespace(currentLines.join("\n"));
    if (content) sections.push({ title: currentTitle, content });
    currentLines = [];
  };

  for (const line of lines) {
    const heading = line.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flushSection();
      currentTitle = heading[1].trim();
    } else {
      currentLines.push(line);
    }
  }
  flushSection();

  return sections.flatMap((section) => (
    splitLongText(section.content, maxLength, overlap).map((content, index) => {
      const checksum = crypto.createHash("sha256").update(content).digest("hex");
      const key = crypto
        .createHash("sha256")
        .update(`${source}:${section.title}:${index}:${checksum}`)
        .digest("hex");

      return {
        key,
        source,
        title: section.title,
        content,
        checksum
      };
    })
  ));
};

const cosineSimilarity = (left = [], right = []) => {
  if (!left.length || left.length !== right.length) return -1;

  let dotProduct = 0;
  let leftMagnitude = 0;
  let rightMagnitude = 0;

  for (let index = 0; index < left.length; index += 1) {
    const leftValue = Number(left[index]);
    const rightValue = Number(right[index]);
    if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) return -1;
    dotProduct += leftValue * rightValue;
    leftMagnitude += leftValue * leftValue;
    rightMagnitude += rightValue * rightValue;
  }

  if (leftMagnitude === 0 || rightMagnitude === 0) return -1;
  return dotProduct / (Math.sqrt(leftMagnitude) * Math.sqrt(rightMagnitude));
};

const retrieveRelevantChunks = async (query) => {
  const embeddingModel = aiProvider.getEmbeddingModel();
  const chunks = await SupportKnowledgeChunk.find({ embeddingModel })
    .select("+embedding key source title content embeddingModel")
    .lean();

  if (chunks.length === 0) {
    const error = new Error("Support knowledge base is not ready. Run: npm run support:ingest");
    error.status = 503;
    error.code = "SUPPORT_KNOWLEDGE_NOT_READY";
    throw error;
  }

  const [queryEmbedding] = await aiProvider.embedTexts([query]);
  const topK = Math.max(1, Math.min(10, Number(process.env.SUPPORT_RAG_TOP_K || 4)));
  const minScore = Number(process.env.SUPPORT_RAG_MIN_SCORE || 0.15);

  return chunks
    .map((chunk) => ({
      key: chunk.key,
      source: chunk.source,
      title: chunk.title,
      content: chunk.content,
      score: cosineSimilarity(queryEmbedding, chunk.embedding)
    }))
    .filter((chunk) => chunk.score >= minScore)
    .sort((left, right) => right.score - left.score)
    .slice(0, topK);
};

const getKnowledgeStatus = async () => {
  const embeddingModel = aiProvider.getEmbeddingModel();
  const chunkCount = await SupportKnowledgeChunk.countDocuments({ embeddingModel });
  return { ready: chunkCount > 0, chunkCount, embeddingModel };
};

module.exports = {
  chunkMarkdown,
  cosineSimilarity,
  getKnowledgeStatus,
  retrieveRelevantChunks
};
