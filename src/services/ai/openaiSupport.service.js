const { OpenAI } = require("openai");

const getChatModel = () => "gpt-4o-mini";
const getEmbeddingModel = () => "text-embedding-3-small";

const createServiceError = (message, status = 503, code = "OPENAI_UNAVAILABLE") => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

const mapOpenAIError = (error) => {
  if (error.status === 401) {
    return createServiceError("OpenAI API Key is invalid or missing.", 500, "OPENAI_AUTH_FAILED");
  }
  if (error.status === 429) {
    return createServiceError("OpenAI Rate Limit exceeded or quota exhausted.", 429, "OPENAI_RATE_LIMIT");
  }
  return createServiceError(`OpenAI API error: ${error.message}`, error.status || 503, "OPENAI_ERROR");
};

const chat = async (messages) => {
  try {
    const openai = new OpenAI();
    const response = await openai.chat.completions.create({
      model: getChatModel(),
      messages,
      temperature: 0.2,
      max_tokens: 500
    });

    const content = response.choices[0]?.message?.content?.trim();
    if (!content) {
      throw createServiceError("OpenAI returned an empty response.", 502, "OPENAI_EMPTY_RESPONSE");
    }

    return content;
  } catch (error) {
    throw mapOpenAIError(error);
  }
};

const embedTexts = async (texts) => {
  const inputs = Array.isArray(texts) ? texts : [texts];
  if (inputs.length === 0) return [];

  try {
    const openai = new OpenAI();
    const response = await openai.embeddings.create({
      model: getEmbeddingModel(),
      input: inputs
    });

    const embeddings = response.data.map(item => item.embedding);
    if (embeddings.length !== inputs.length) {
      throw createServiceError("OpenAI returned invalid embeddings count.", 502, "OPENAI_INVALID_EMBEDDING");
    }

    return embeddings;
  } catch (error) {
    throw mapOpenAIError(error);
  }
};

const getStatus = async () => {
  try {
    if (!process.env.OPENAI_API_KEY) {
      throw new Error("Missing OPENAI_API_KEY");
    }
    
    return {
      available: true,
      chatModel: getChatModel(),
      embeddingModel: getEmbeddingModel(),
      chatModelInstalled: true,
      embeddingModelInstalled: true
    };
  } catch (_error) {
    return {
      available: false,
      chatModel: getChatModel(),
      embeddingModel: getEmbeddingModel(),
      chatModelInstalled: false,
      embeddingModelInstalled: false
    };
  }
};

module.exports = {
  chat,
  embedTexts,
  getChatModel,
  getEmbeddingModel,
  getStatus
};
