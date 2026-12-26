const ollamaSupport = require("./ollamaSupport.service");
const openaiSupport = require("./openaiSupport.service");

const getProvider = () => {
  if (process.env.AI_MODE === "ONLINE") {
    return openaiSupport;
  }
  return ollamaSupport;
};

module.exports = {
  chat: (...args) => getProvider().chat(...args),
  embedTexts: (...args) => getProvider().embedTexts(...args),
  getChatModel: () => getProvider().getChatModel(),
  getEmbeddingModel: () => getProvider().getEmbeddingModel(),
  getStatus: () => getProvider().getStatus()
};
