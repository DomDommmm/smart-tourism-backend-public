const axios = require("axios");
const { OpenAI } = require("openai");

const { PLACE_TYPE_ENUM, PLACE_ATTRIBUTE_ENUM } = require("../../utils/placeTaxonomy");

const OLLAMA_URL = process.env.OLLAMA_URL || "http://127.0.0.1:11434/api/generate";
const OLLAMA_MODEL = process.env.OLLAMA_INTENT_MODEL || "qwen3.6:35b";
const OLLAMA_TIMEOUT_MS = Number(process.env.OLLAMA_TIMEOUT_MS || 120000);

const VIBE_KEYS = [
  "quiet",
  "wifi",
  "spacious",
  "service",
  "view",
  "food_quality",
  "ambiance"
];

const DEFAULT_VIBE = Object.fromEntries(VIBE_KEYS.map((key) => [key, 0.5]));
const PLACE_TYPE_SET = new Set(PLACE_TYPE_ENUM);
const PLACE_ATTRIBUTE_SET = new Set(PLACE_ATTRIBUTE_ENUM);

const clamp01 = (value, fallback = 0.5) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return fallback;
  return Math.max(0, Math.min(1, numeric));
};

const buildPrompt = (userPrompt) => `
You analyze a user's natural-language request for a place recommendation.

Return ONLY one valid JSON object. Do not include markdown, explanation, or reasoning.

The JSON must have exactly this structure:
{
  "vibe": {
    "quiet": 0.5000,
    "wifi": 0.5000,
    "spacious": 0.5000,
    "service": 0.5000,
    "view": 0.5000,
    "food_quality": 0.5000,
    "ambiance": 0.5000
  },
  "requiredTypes": ["coffee"],
  "requiredAttributes": ["workspace"]
}

Rules for vibe scores:
- Every score must be a number from 0.0000 to 1.0000.
- A higher score means the user wants more of that quality.
- Use exactly 0.5000 when the user does not mention or imply that quality.
- Infer reasonable preferences from the user's purpose. For example, working or studying implies high wifi and quiet.
- food_quality includes meals, coffee, and drinks.

Rules for required tags:
- Select only tags that are necessary for the requested purpose.
- For "requiredTypes", select ZERO OR MORE values ONLY from this EXACT list:
${JSON.stringify(PLACE_TYPE_ENUM)}
- For "requiredAttributes", select ZERO OR MORE values ONLY from this EXACT list:
${JSON.stringify(PLACE_ATTRIBUTE_ENUM)}
- "a place to work" or "a place to study" requires "workspace" in requiredAttributes.
- A meal or restaurant request requires "food" in requiredTypes.
- Return empty arrays if no explicit requirement is inferred.

User request:
${JSON.stringify(userPrompt)}
`.trim();

const extractJson = (value) => {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value;
  }

  const text = String(value || "").trim();
  if (!text) return null;

  try {
    return JSON.parse(text);
  } catch {
    // Continue with extraction for models that wrap JSON in extra text.
  }

  const fencedMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  if (fencedMatch) {
    try {
      return JSON.parse(fencedMatch[1]);
    } catch {
      // Continue with balanced object extraction.
    }
  }

  for (let start = 0; start < text.length; start++) {
    if (text[start] !== "{") continue;

    let depth = 0;
    let inString = false;
    let escaped = false;

    for (let end = start; end < text.length; end++) {
      const char = text[end];

      if (inString) {
        if (escaped) {
          escaped = false;
        } else if (char === "\\") {
          escaped = true;
        } else if (char === "\"") {
          inString = false;
        }
        continue;
      }

      if (char === "\"") {
        inString = true;
      } else if (char === "{") {
        depth++;
      } else if (char === "}") {
        depth--;
        if (depth === 0) {
          try {
            return JSON.parse(text.slice(start, end + 1));
          } catch {
            break;
          }
        }
      }
    }
  }

  return null;
};

const normalizeArray = (arr, validSet) => {
  const raw = Array.isArray(arr) ? arr : typeof arr === "string" ? [arr] : [];
  return [...new Set(
    raw
      .map((tag) => String(tag).trim().toLowerCase())
      .filter((tag) => validSet.has(tag))
  )];
};

const normalizeAnalysis = (analysis = {}) => {
  const rawVibe = analysis.vibe || analysis.aspectScores || {};
  const vibe = Object.fromEntries(
    VIBE_KEYS.map((key) => [key, clamp01(rawVibe[key], DEFAULT_VIBE[key])])
  );

  return {
    vibe,
    requiredTypes: normalizeArray(analysis.requiredTypes ?? analysis.type, PLACE_TYPE_SET),
    requiredAttributes: normalizeArray(analysis.requiredAttributes ?? analysis.attributes, PLACE_ATTRIBUTE_SET)
  };
};

const createServiceError = (message, status = 503) => {
  const error = new Error(message);
  error.status = status;
  return error;
};

const analyzePromptOllama = async (userPrompt) => {
  let response;
  try {
    response = await axios.post(
      OLLAMA_URL,
      {
        model: OLLAMA_MODEL,
        prompt: buildPrompt(userPrompt),
        stream: false,
        format: "json",
        options: {
          temperature: 0.2
        }
      },
      { timeout: OLLAMA_TIMEOUT_MS }
    );
  } catch (error) {
    const detail = error.code === "ECONNREFUSED"
      ? "Ollama is not running"
      : error.message;
    throw createServiceError(`Could not analyze prompt: ${detail}`);
  }

  const parsed = extractJson(response.data?.response) || extractJson(response.data?.thinking);
  if (!parsed) {
    throw createServiceError("Ollama returned an invalid JSON response");
  }

  return normalizeAnalysis(parsed);
};

const analyzePromptOpenAI = async (userPrompt) => {
  try {
    const openai = new OpenAI();
    const response = await openai.chat.completions.create({
      model: "gpt-4o-mini",
      messages: [
        { role: "system", content: "You are a JSON-only extraction system." },
        { role: "user", content: buildPrompt(userPrompt) }
      ],
      response_format: { type: "json_object" },
      temperature: 0.2
    });

    const parsed = JSON.parse(response.choices[0].message.content);
    return normalizeAnalysis(parsed);
  } catch (error) {
    throw createServiceError(`OpenAI API error: ${error.message}`);
  }
};

const analyzePrompt = async (userPrompt) => {
  if (process.env.AI_MODE === "ONLINE") {
    return analyzePromptOpenAI(userPrompt);
  }
  return analyzePromptOllama(userPrompt);
};

module.exports = {
  analyzePrompt,
  buildPrompt,
  extractJson,
  normalizeAnalysis,
  VIBE_KEYS
};
