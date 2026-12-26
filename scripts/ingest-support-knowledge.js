require("dotenv").config();

const fs = require("fs/promises");
const path = require("path");
const mongoose = require("mongoose");

const connectDB = require("../src/config/db");
const SupportKnowledgeChunk = require("../src/models/supportKnowledgeChunk.model");
const ollamaSupportService = require("../src/services/ai/ollamaSupport.service");
const { chunkMarkdown } = require("../src/services/rag/supportRag.service");

const KNOWLEDGE_DIR = path.join(__dirname, "..", "knowledge", "support");
const EMBEDDING_BATCH_SIZE = 8;

const readKnowledgeFiles = async () => {
  const entries = await fs.readdir(KNOWLEDGE_DIR, { withFileTypes: true });
  const fileNames = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith(".md"))
    .map((entry) => entry.name)
    .sort();

  return Promise.all(fileNames.map(async (fileName) => ({
    source: fileName,
    content: await fs.readFile(path.join(KNOWLEDGE_DIR, fileName), "utf8")
  })));
};

const run = async () => {
  await connectDB();
  const files = await readKnowledgeFiles();
  const chunks = files.flatMap((file) => chunkMarkdown(file.content, file.source));

  if (chunks.length === 0) {
    throw new Error(`No Markdown knowledge was found in ${KNOWLEDGE_DIR}`);
  }

  const embeddingModel = ollamaSupportService.getEmbeddingModel();
  const indexedKeys = [];

  for (let start = 0; start < chunks.length; start += EMBEDDING_BATCH_SIZE) {
    const batch = chunks.slice(start, start + EMBEDDING_BATCH_SIZE);
    const embeddings = await ollamaSupportService.embedTexts(batch.map((chunk) => chunk.content));

    await Promise.all(batch.map((chunk, index) => {
      indexedKeys.push(chunk.key);
      return SupportKnowledgeChunk.updateOne(
        { key: chunk.key },
        {
          $set: {
            ...chunk,
            embedding: embeddings[index],
            embeddingModel
          }
        },
        { upsert: true, runValidators: true }
      );
    }));

    console.log(`Indexed ${Math.min(start + batch.length, chunks.length)}/${chunks.length} chunks`);
  }

  const staleResult = await SupportKnowledgeChunk.deleteMany({
    embeddingModel,
    key: { $nin: indexedKeys }
  });

  console.log(
    `Support knowledge ready: ${chunks.length} chunks, model=${embeddingModel}, removed=${staleResult.deletedCount || 0}`
  );
};

run()
  .catch((error) => {
    console.error(`Support knowledge ingestion failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
