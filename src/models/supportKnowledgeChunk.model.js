const mongoose = require("mongoose");

const supportKnowledgeChunkSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    source: { type: String, required: true, trim: true, index: true },
    title: { type: String, required: true, trim: true },
    content: { type: String, required: true, trim: true },
    embedding: { type: [Number], required: true, select: false },
    embeddingModel: { type: String, required: true, trim: true, index: true },
    checksum: { type: String, required: true, trim: true }
  },
  { timestamps: true }
);

supportKnowledgeChunkSchema.index({ embeddingModel: 1, source: 1 });

module.exports = mongoose.model("SupportKnowledgeChunk", supportKnowledgeChunkSchema);
