const fs = require("fs");
const path = require("path");
const { PLACE_TYPE_ENUM } = require("./src/utils/placeTaxonomy");

const outputPath = path.join(__dirname, "places.json");
const inputCandidates = [
  process.env.PLACES_INPUT,
  path.join(__dirname, "../../dataset_crawler-google-places_2026-06-03_09-29-52-943 (1).json"),
  path.join(__dirname, "places.raw.json"),
  outputPath
].filter(Boolean);

const SYSTEM_TYPES = PLACE_TYPE_ENUM;
const SYSTEM_TYPE_SET = new Set(SYSTEM_TYPES);
const DEFAULT_OPERATING_HOURS = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek,
  open: 480,
  close: 1320
}));

const DAY_NAME_TO_INDEX = {
  sunday: 0,
  sun: 0,
  "chu nhat": 0,
  monday: 1,
  mon: 1,
  "thu hai": 1,
  tuesday: 2,
  tue: 2,
  "thu ba": 2,
  wednesday: 3,
  wed: 3,
  "thu tu": 3,
  thursday: 4,
  thu: 4,
  "thu nam": 4,
  friday: 5,
  fri: 5,
  "thu sau": 5,
  saturday: 6,
  sat: 6,
  "thu bay": 6
};

const TYPE_KEYWORDS = {
  cultural: [
    "bao tang", "bảo tàng", "di tich", "di tích", "lich su", "lịch sử", "dia dao", "địa đạo",
    "nha tho", "nhà thờ", "den tho", "đền thờ", "temple", "pagoda", "church",
    "museum", "historic", "heritage", "landmark", "open air museum", "duong ham", "đường hầm"
  ],
  shopping: [
    "mua sam", "mua sắm", "market", "sieu thi", "siêu thị", "trung tam thuong mai",
    "trung tâm thương mại", "mall", "plaza", "mart", "store", "shop", "shopping",
    "vincom", "aeon", "takashimaya", "department store"
  ],
  nightlife: [
    "bar", "pub", "club", "night", "beer", "lounge", "karaoke", "rooftop", "cocktail",
    "nhau", "nhậu", "bia", "quan bar", "quán bar"
  ],
  workspace: [
    "khong gian lam viec chia se", "không gian làm việc chia sẻ", "coworking", "co-working",
    "workspace", "study", "library", "thu vien", "thư viện", "van phong", "văn phòng",
    "internet", "cybercore", "laptop", "deadline", "lam viec", "làm việc", "hoc tap", "học tập"
  ],
  nature: [
    "cong vien", "công viên", "thao cam vien", "thảo cầm viên", "sinh thai", "sinh thái",
    "park", "zoo", "nature", "rung", "rừng", "vuon bach thu", "vườn bách thú", "botanical",
    "garden cafe", "ben rung", "bên rừng"
  ],
  beach: [
    "bien", "biển", "bai tam", "bãi tắm", "beach", "sea", "seaside", "hai san", "hải sản"
  ],
  mountain: [
    "nui", "núi", "mountain", "deo", "đèo", "cam trai", "cắm trại", "camp", "hill"
  ],
  food: [
    "nha hang", "nhà hàng", "quan ca phe", "quán cà phê", "cafe", "coffee", "food", "pho",
    "phở", "banh", "bánh", "lau", "lẩu", "nuong", "nướng", "bakery", "restaurant",
    "bistro", "quan an", "quán ăn", "tea", "tra sua", "trà sữa", "dessert", "com tam", "cơm tấm"
  ]
};

const INDOOR_KEYWORDS = [
  "may lanh", "máy lạnh", "dieu hoa", "điều hòa", "trong nha", "trong nhà", "aircon",
  "air conditioner", "indoor", "cozy", "am cung", "ấm cúng", "am ap", "ấm áp", "phong lanh",
  "phòng lạnh", "mall", "sieu thi", "siêu thị", "bao tang", "bảo tàng", "trung tam thuong mai",
  "trung tâm thương mại", "cinema", "rap phim", "rạp phim", "khach san", "khách sạn",
  "nha hang", "nhà hàng", "van phong", "văn phòng", "phong rieng", "phòng riêng"
];

const OUTDOOR_KEYWORDS = [
  "san vuon", "sân vườn", "ngoai troi", "ngoài trời", "rooftop", "ban cong", "ban công",
  "via he", "vỉa hè", "thoang mat", "thoáng mát", "gio mat", "gió mát", "thien nhien",
  "thiên nhiên", "cong vien", "công viên", "garden", "terrace", "outdoor", "balcony",
  "cay xanh", "cây xanh", "khong gian xanh", "không gian xanh", "san gon", "sân gôn",
  "vuon", "vườn", "zoo", "park"
];

const WATER_KEYWORDS = [
  "gan song", "gần sông", "gan ho", "gần hồ", "gan bien", "gần biển", "ho boi", "hồ bơi",
  "ho ca", "hồ cá", "kenh", "kênh", "rach", "rạch", "bo ke", "bờ kè", "bo song", "bờ sông",
  "bo ho", "bờ hồ", "view song", "view sông", "view ho", "view hồ", "view bien", "view biển",
  "river", "lake", "sea", "beach",
  "pool", "waterfront", "thac nuoc", "thác nước", "dam sen", "đầm sen"
];

const WORKSPACE_NEGATIVE_KEYWORDS = [
  "khong thich hop de ngoi lam viec",
  "không thích hợp để ngồi làm việc",
  "khong phu hop lam viec",
  "không phù hợp làm việc",
  "khong phu hop de lam viec",
  "không phù hợp để làm việc"
];

const normalizeText = (value) => {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
};

const compactText = (parts = []) => {
  return parts
    .flat()
    .filter((value) => value !== undefined && value !== null)
    .map((value) => String(value))
    .join(" ");
};

const includesKeyword = (normalizedText, keywords) => {
  return keywords.some((keyword) => hasKeyword(normalizedText, keyword));
};

const keywordScore = (normalizedText, keywords) => {
  return keywords.reduce((score, keyword) => {
    return hasKeyword(normalizedText, keyword) ? score + 1 : score;
  }, 0);
};

const hasKeyword = (normalizedText, keyword) => {
  const normalizedKeyword = normalizeText(keyword).trim();
  if (!normalizedKeyword) return false;

  if (normalizedKeyword.includes(" ")) {
    return normalizedText.includes(normalizedKeyword);
  }

  const escaped = normalizedKeyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`).test(normalizedText);
};

const mapCategoryToType = (categories = [], context = {}) => {
  const categoryText = normalizeText(compactText([categories, context.name, context.description]));
  const categoryOnlyText = normalizeText(compactText([categories, context.description]));
  const reviewText = normalizeText(compactText(context.reviews || []));
  const hasWorkspaceNegative = includesKeyword(reviewText, WORKSPACE_NEGATIVE_KEYWORDS);

  const scores = SYSTEM_TYPES.reduce((result, type) => {
    const typeText = ["beach", "mountain"].includes(type) ? categoryOnlyText : categoryText;
    const categoryScore = keywordScore(typeText, TYPE_KEYWORDS[type]) * 3;
    const reviewScore = type !== "workspace" || hasWorkspaceNegative
      ? 0
      : keywordScore(reviewText, TYPE_KEYWORDS[type]);
    result[type] = categoryScore + reviewScore;
    return result;
  }, {});

  const specialTypes = SYSTEM_TYPES.filter((type) => type !== "food");
  const bestSpecialType = specialTypes.reduce((best, type) => {
    return scores[type] > scores[best] ? type : best;
  }, specialTypes[0]);

  if (scores[bestSpecialType] > 0) {
    return bestSpecialType;
  }

  if (scores.food > 0) {
    return "food";
  }

  return "food";
};

const normalizeTypes = (value) => {
  const types = Array.isArray(value) ? value : [value];
  const normalized = [...new Set(types.filter((type) => SYSTEM_TYPE_SET.has(type)))];
  return normalized.length > 0 ? normalized : ["food"];
};

const normalizeEnumTags = (...tagGroups) => {
  return [...new Set(tagGroups.flat().filter((tag) => SYSTEM_TYPE_SET.has(tag)))];
};

const inferContextAttributes = (categories = [], reviews = [], context = {}) => {
  const types = Array.isArray(context.type) ? context.type : [context.type || "food"];
  const type = types[0];
  const textToSearch = normalizeText(compactText([
    categories,
    reviews,
    context.name,
    context.description
  ]));

  const hasIndoorSignal = includesKeyword(textToSearch, INDOOR_KEYWORDS);
  const hasOutdoorSignal = includesKeyword(textToSearch, OUTDOOR_KEYWORDS);
  const hasWaterSignal = includesKeyword(textToSearch, WATER_KEYWORDS);
  const naturallyOutdoor = ["nature", "beach", "mountain"].includes(type);

  const outdoor = hasOutdoorSignal || naturallyOutdoor;
  const indoor = hasIndoorSignal || (!outdoor && !naturallyOutdoor);

  return {
    indoor,
    outdoor,
    besideWater: hasWaterSignal || types.includes("beach")
  };
};

const timeToMinutes = (value) => {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const raw = String(value || "").trim().toLowerCase();
  if (!raw) return null;

  const normalized = raw
    .replace(/\./g, ":")
    .replace(/\s+/g, " ")
    .replace("noon", "12:00 pm")
    .replace("midnight", "12:00 am");
  const match = normalized.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;

  let hours = Number(match[1]);
  const minutes = Number(match[2] || 0);
  const meridiem = match[3];

  if (meridiem === "pm" && hours < 12) hours += 12;
  if (meridiem === "am" && hours === 12) hours = 0;

  return hours * 60 + minutes;
};

const parseDayOfWeek = (value) => {
  if (typeof value === "number" && value >= 0 && value <= 6) return value;
  const normalized = normalizeText(value).trim();
  return DAY_NAME_TO_INDEX[normalized];
};

const parseHoursRange = (value) => {
  const raw = String(value || "");
  const parts = raw.split(/\s+(?:to|-|–|—)\s+/i);
  if (parts.length !== 2) return null;

  const open = timeToMinutes(parts[0]);
  const close = timeToMinutes(parts[1]);
  if (open === null || close === null) return null;

  return { open, close };
};

const normalizeOperatingHoursEntry = (entry) => {
  const dayOfWeek = parseDayOfWeek(entry.dayOfWeek ?? entry.day ?? entry.weekday);
  const open = timeToMinutes(entry.open);
  const close = timeToMinutes(entry.close);

  if (dayOfWeek !== undefined && open !== null && close !== null) {
    return { dayOfWeek, open, close };
  }

  if (dayOfWeek !== undefined && entry.hours) {
    const range = parseHoursRange(entry.hours);
    if (range) return { dayOfWeek, ...range };
  }

  return null;
};

const extractOperatingHours = (openingHours = []) => {
  if (Array.isArray(openingHours)) {
    const schedules = openingHours
      .map((entry) => {
        if (typeof entry === "string") {
          const [day, hours] = entry.split(/:\s(.+)/);
          return normalizeOperatingHoursEntry({ day, hours });
        }
        return normalizeOperatingHoursEntry(entry);
      })
      .filter(Boolean);

    return schedules.length > 0 ? schedules : DEFAULT_OPERATING_HOURS;
  }

  if (openingHours?.open && openingHours?.close) {
    const open = timeToMinutes(openingHours.open);
    const close = timeToMinutes(openingHours.close);
    if (open !== null && close !== null) {
      return Array.from({ length: 7 }, (_, dayOfWeek) => ({ dayOfWeek, open, close }));
    }
  }

  return DEFAULT_OPERATING_HOURS;
};

const readInput = () => {
  const inputPath = inputCandidates.find((candidate) => fs.existsSync(candidate));

  if (!inputPath) {
    throw new Error("Không tìm thấy file input Apify hoặc places.json hiện có.");
  }

  return {
    inputPath,
    data: JSON.parse(fs.readFileSync(inputPath, "utf8"))
  };
};

const extractReviews = (item) => {
  return (item.reviews || [])
    .map((review) => typeof review === "string" ? review : review?.text)
    .filter((text) => text && text.trim().length > 0);
};

const normalizePlace = (item) => {
  const categories = item.categories || item.tags || [];
  const reviews = extractReviews(item);
  const name = item.title || item.name || "Unknown Place";
  const description = item.description || "";
  const type = normalizeTypes(item.type || mapCategoryToType(categories, { name, description, reviews }));
  const contextAttributes = inferContextAttributes(categories, reviews, { name, description, type });

  return {
    googlePlaceId: item.googlePlaceId || item.placeId || item.place_id || item.cid || item.url,
    name,
    type,
    location: {
      type: "Point",
      coordinates: [
        item.location?.lng ?? item.longitude ?? 0,
        item.location?.lat ?? item.latitude ?? 0
      ]
    },
    address: item.address || "",
    operatingHours: extractOperatingHours(item.openingHours || item.operatingHours),
    googleRating: item.totalScore ?? item.googleRating ?? 0,
    googleReviews: item.reviewsCount ?? item.googleReviews ?? 0,
    ...contextAttributes,
    imageUrl: item.imageUrl || item.imageUrls?.[0] || "",
    tags: normalizeEnumTags(type, categories),
    description,
    reviews
  };
};

const main = () => {
  const { inputPath, data } = readInput();
  const formattedPlaces = data.map(normalizePlace);
  const validPlaces = formattedPlaces.filter((place) => {
    const [lng, lat] = place.location.coordinates;
    return place.googlePlaceId && lat !== 0 && lng !== 0;
  });

  fs.writeFileSync(outputPath, JSON.stringify(validPlaces, null, 2));
  console.log(`✅ Biến đổi thành công từ ${path.basename(inputPath)}. Đã lưu ${validPlaces.length} địa điểm vào places.json`);
};

if (require.main === module) {
  try {
    main();
  } catch (error) {
    console.error("❌ Lỗi khi biến đổi dữ liệu:", error);
    process.exitCode = 1;
  }
}

module.exports = {
  mapCategoryToType,
  inferContextAttributes,
  normalizePlace,
  extractOperatingHours
};
