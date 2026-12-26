/**
 * ABSA Service v2.0 — Aspect-Based Sentiment Analysis
 * ─────────────────────────────────────────────────────
 * Thay thế mock random bằng keyword-based logic thực.
 *
 * Cách hoạt động:
 *   1. analyzeReviews(reviews) — quét keyword trong text → aspect scores [0,1]
 *   2. calculateNLPSimilarity(aspectScores, intent) — cosine-like similarity
 *      giữa aspect scores của địa điểm và intent vector của người dùng
 *
 * Aspects: wifi | quiet | spacious | service | view | food_quality | ambiance
 * Intents: study | dating | coffee | nightlife | family
 */

// ─────────────────────────────────────────────────────────────────────────────
// KEYWORD DICTIONARIES
// ─────────────────────────────────────────────────────────────────────────────
const ASPECT_KEYWORDS = {
  wifi: {
    positive: ["wifi tốt", "wifi nhanh", "wifi mạnh", "kết nối tốt", "internet ổn định",
               "good wifi", "fast wifi", "strong signal", "free wifi", "mạng tốt"],
    negative: ["wifi yếu", "không có wifi", "mất mạng", "lag", "chậm", "no wifi", "bad wifi"]
  },
  quiet: {
    positive: ["yên tĩnh", "tĩnh lặng", "không ồn", "tập trung được", "peaceful",
               "quiet", "calm", "serene", "tranquil", "ít người", "vắng"],
    negative: ["ồn ào", "náo nhiệt", "đông đúc", "noisy", "loud", "crowded", "chaotic"]
  },
  spacious: {
    positive: ["rộng rãi", "không gian rộng", "thoáng mát", "thoải mái", "không chật",
               "spacious", "roomy", "open space", "airy", "nhiều chỗ ngồi"],
    negative: ["chật", "chật chội", "thiếu chỗ", "crowded", "cramped", "nhỏ hẹp", "chật hẹp"]
  },
  service: {
    positive: ["phục vụ tốt", "nhân viên nhiệt tình", "dịch vụ tốt", "staff thân thiện",
               "good service", "friendly staff", "attentive", "professional", "lịch sự"],
    negative: ["phục vụ tệ", "nhân viên thô lỗ", "lâu phục vụ", "bad service",
               "rude staff", "slow service", "ignorant", "unfriendly"]
  },
  view: {
    positive: ["view đẹp", "cảnh đẹp", "nhìn ra hồ", "nhìn ra biển", "tầng cao",
               "beautiful view", "scenic", "panoramic", "lake view", "city view", "rooftop"],
    negative: ["không có view", "view xấu", "nhìn ra tường", "no view", "ugly view"]
  },
  food_quality: {
    positive: ["đồ ăn ngon", "món ăn tuyệt", "cà phê ngon", "đồ uống tốt",
               "good food", "delicious", "tasty", "great coffee", "yummy", "fresh"],
    negative: ["đồ ăn dở", "cà phê tệ", "không ngon", "bad food", "tasteless",
               "overpriced food", "bland", "horrible taste"]
  },
  ambiance: {
    positive: ["không khí đẹp", "decor đẹp", "lãng mạn", "ấm cúng", "cozy", "aesthetic",
               "beautiful decor", "romantic", "charming", "instagrammable", "sang trọng"],
    negative: ["không khí tệ", "decor xấu", "cũ kỹ", "bẩn", "dirty", "old", "ugly decor"]
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// INTENT → ASPECT WEIGHT VECTORS
// (mỗi intent cần những khía cạnh nào, với trọng số bao nhiêu)
// ─────────────────────────────────────────────────────────────────────────────
const INTENT_VECTORS = {
  study: {
    wifi: 0.95,
    quiet: 0.90,
    spacious: 0.60,
    service: 0.30,
    view: 0.10,
    food_quality: 0.20,
    ambiance: 0.25
  },
  dating: {
    wifi: 0.10,
    quiet: 0.50,
    spacious: 0.40,
    service: 0.80,
    view: 0.95,
    food_quality: 0.70,
    ambiance: 0.95
  },
  coffee: {
    wifi: 0.60,
    quiet: 0.50,
    spacious: 0.50,
    service: 0.85,
    view: 0.40,
    food_quality: 0.90,
    ambiance: 0.70
  },
  nightlife: {
    wifi: 0.10,
    quiet: 0.05,
    spacious: 0.80,
    service: 0.70,
    view: 0.40,
    food_quality: 0.60,
    ambiance: 0.85
  },
  family: {
    wifi: 0.30,
    quiet: 0.30,
    spacious: 0.95,
    service: 0.90,
    view: 0.40,
    food_quality: 0.85,
    ambiance: 0.60
  }
};

// ─────────────────────────────────────────────────────────────────────────────
// 1. analyzeReviews — Keyword-based ABSA
//    Input:  array of review strings
//    Output: { wifi: 0.82, quiet: 0.45, ... } aspect scores [0, 1]
// ─────────────────────────────────────────────────────────────────────────────
const analyzeReviews = (reviews = []) => {
  const aspects = Object.keys(ASPECT_KEYWORDS);
  const scores = {};

  for (const aspect of aspects) {
    let positiveCount = 0;
    let negativeCount = 0;
    const keywords = ASPECT_KEYWORDS[aspect];

    for (const review of reviews) {
      const lowerReview = review.toLowerCase();

      for (const kw of keywords.positive) {
        if (lowerReview.includes(kw.toLowerCase())) positiveCount++;
      }
      for (const kw of keywords.negative) {
        if (lowerReview.includes(kw.toLowerCase())) negativeCount++;
      }
    }

    const total = positiveCount + negativeCount;
    if (total === 0) {
      scores[aspect] = 0.5; // Neutral nếu không có đủ data
    } else {
      // Sigmoid-like normalization
      scores[aspect] = Math.max(0.1, Math.min(0.95, positiveCount / total));
    }
  }

  return scores;
};

// ─────────────────────────────────────────────────────────────────────────────
// 2. calculateNLPSimilarity — Weighted dot-product similarity
//    Input:  placeAspects = { wifi: 0.9, quiet: 0.8, ... }
//            intent = "study" | "dating" | "coffee" | "nightlife" | "family"
//    Output: similarity score [0, 1]
// ─────────────────────────────────────────────────────────────────────────────
const calculateNLPSimilarity = (placeAspects, intent = "coffee") => {
  const intentWeights = INTENT_VECTORS[intent] || INTENT_VECTORS.coffee;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const [aspect, intentWeight] of Object.entries(intentWeights)) {
    // Nếu DB chưa có aspect score → dùng 0.5 (neutral)
    const placeScore = placeAspects[aspect] ?? 0.5;
    weightedSum += placeScore * intentWeight;
    totalWeight += intentWeight;
  }

  return totalWeight > 0 ? Math.min(1.0, weightedSum / totalWeight) : 0.5;
};

// ─────────────────────────────────────────────────────────────────────────────
// 3. getIntentDescription — Human-readable intent info
// ─────────────────────────────────────────────────────────────────────────────
const getIntentDescription = (intent) => {
  const descriptions = {
    study:    "Học tập / Làm việc (ưu tiên: WiFi, yên tĩnh)",
    dating:   "Hẹn hò / Lãng mạn (ưu tiên: view, ambiance)",
    coffee:   "Cà phê / Gặp gỡ bạn bè (ưu tiên: đồ uống, service)",
    nightlife:"Vui chơi buổi tối (ưu tiên: không gian, ambiance)",
    family:   "Đi cùng gia đình (ưu tiên: rộng rãi, đồ ăn)"
  };
  return descriptions[intent] || intent;
};

module.exports = {
  analyzeReviews,
  calculateNLPSimilarity,
  getIntentDescription,
  INTENT_VECTORS
};
