const axios = require("axios");

const DEFAULT_BASE_URL = "http://127.0.0.1:11434";

const getBaseUrl = () => {
  const configuredUrl = process.env.SUPPORT_OLLAMA_BASE_URL || process.env.OLLAMA_URL || DEFAULT_BASE_URL;
  return configuredUrl.replace(/\/(api\/(generate|chat|embed|embeddings))?\/?$/, "");
};

const getChatModel = () => process.env.SUPPORT_OLLAMA_CHAT_MODEL || "qwen2.5:3b";
const getEmbeddingModel = () => process.env.SUPPORT_OLLAMA_EMBED_MODEL || "nomic-embed-text";
const getTimeoutMs = () => Number(process.env.SUPPORT_OLLAMA_TIMEOUT_MS || 120000);

const createServiceError = (message, status = 503, code = "OLLAMA_UNAVAILABLE") => {
  const error = new Error(message);
  error.status = status;
  error.code = code;
  return error;
};

const mapOllamaError = (error, model) => {
  if (error.code === "ECONNABORTED" || error.code === "ETIMEDOUT") {
    return createServiceError(
      "Ollama took too long to respond. Try a smaller model or increase SUPPORT_OLLAMA_TIMEOUT_MS.",
      504,
      "OLLAMA_TIMEOUT"
    );
  }

  if (error.code === "ECONNREFUSED") {
    return createServiceError(
      "Ollama is not running. Start Ollama and try again.",
      503,
      "OLLAMA_OFFLINE"
    );
  }

  const ollamaMessage = error.response?.data?.error;
  if (error.response?.status === 404 || String(ollamaMessage || "").toLowerCase().includes("model")) {
    return createServiceError(
      `Ollama model '${model}' is unavailable. Run: ollama pull ${model}`,
      503,
      "OLLAMA_MODEL_MISSING"
    );
  }

  return createServiceError(
    ollamaMessage || "Ollama support service is unavailable.",
    error.response?.status >= 400 && error.response?.status < 500 ? 502 : 503
  );
};

const post = async (path, payload, model) => {
  try {
    return await axios.post(`${getBaseUrl()}${path}`, payload, {
      timeout: getTimeoutMs(),
      headers: { "Content-Type": "application/json" }
    });
  } catch (error) {
    throw mapOllamaError(error, model);
  }
};

const chat = async (messages) => {
  const model = getChatModel();
  const response = await post("/api/chat", {
    model,
    messages,
    stream: false,
    options: {
      temperature: 0.2,
      num_predict: 500
    }
  }, model);

  const content = response.data?.message?.content?.trim();
  if (!content) {
    throw createServiceError("Ollama returned an empty support response.", 502, "OLLAMA_EMPTY_RESPONSE");
  }

  return content;
};

const embedTexts = async (texts) => {
  const inputs = Array.isArray(texts) ? texts : [texts];
  const model = getEmbeddingModel();

  if (inputs.length === 0) return [];

  try {
    const response = await axios.post(`${getBaseUrl()}/api/embed`, { model, input: inputs }, {
      timeout: getTimeoutMs(),
      headers: { "Content-Type": "application/json" }
    });
    const embeddings = response.data?.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== inputs.length) {
      throw createServiceError("Ollama returned invalid embeddings.", 502, "OLLAMA_INVALID_EMBEDDING");
    }
    return embeddings;
  } catch (error) {
    if (error.code === "OLLAMA_INVALID_EMBEDDING") throw error;

    const endpointMessage = String(error.response?.data?.error || error.response?.data || "");
    const legacyApiRequired = error.response?.status === 404 && /page not found/i.test(endpointMessage);
    if (!legacyApiRequired) throw mapOllamaError(error, model);

    const responses = await Promise.all(inputs.map((prompt) => (
      post("/api/embeddings", { model, prompt }, model)
    )));
    const embeddings = responses.map((response) => response.data?.embedding);
    if (embeddings.some((embedding) => !Array.isArray(embedding))) {
      throw createServiceError("Ollama returned invalid embeddings.", 502, "OLLAMA_INVALID_EMBEDDING");
    }
    return embeddings;
  }
};

const getStatus = async () => {
  try {
    const response = await axios.get(`${getBaseUrl()}/api/tags`, { timeout: 3000 });
    const installedModels = (response.data?.models || []).map((item) => item.name || item.model);
    return {
      available: true,
      chatModel: getChatModel(),
      embeddingModel: getEmbeddingModel(),
      chatModelInstalled: installedModels.some((name) => name?.startsWith(getChatModel())),
      embeddingModelInstalled: installedModels.some((name) => name?.startsWith(getEmbeddingModel()))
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
  getBaseUrl,
  getChatModel,
  getEmbeddingModel,
  getStatus
};
