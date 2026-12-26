const mongoose = require("mongoose");
const { PLACE_TYPE_ENUM, PLACE_ATTRIBUTE_ENUM } = require("../utils/placeTaxonomy");

// Store time as minutes from midnight (0 to 1440+)
// e.g., 08:00 AM -> 480. 10:00 PM -> 1320. 02:00 AM (next day) -> 1560.
const operatingHoursSchema = new mongoose.Schema(
  {
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    open: { type: Number, default: 480, min: 0 }, 
    close: { type: Number, default: 1320, min: 0 } 
  },
  { _id: false }
);

const aspectScoresSchema = new mongoose.Schema(
  {
    wifi: { type: Number, default: 0.5, min: 0, max: 1 },
    quiet: { type: Number, default: 0.5, min: 0, max: 1 },
    spacious: { type: Number, default: 0.5, min: 0, max: 1 },
    service: { type: Number, default: 0.5, min: 0, max: 1 },
    view: { type: Number, default: 0.5, min: 0, max: 1 },
    food_quality: { type: Number, default: 0.5, min: 0, max: 1 },
    ambiance: { type: Number, default: 0.5, min: 0, max: 1 }
  },
  { _id: false }
);

const environmentClassificationSchema = new mongoose.Schema(
  {
    source: {
      type: String,
      enum: ["manual", "ml", "rule", "unknown"],
      default: "unknown"
    },
    confidence: { type: Number, default: 0, min: 0, max: 1 },
    modelVersion: { type: String, default: "" },
    classifiedAt: { type: Date, default: null }
  },
  { _id: false }
);

const placeSchema = new mongoose.Schema(
  {
    // 1. Idempotency Key (CRITICAL for crawling)
    googlePlaceId: { type: String, unique: true, required: true },

    name: { type: String, required: true, trim: true },
    type: {
      type: String,
      enum: PLACE_TYPE_ENUM,
      required: true
    },
    attributes: {
      type: [{
        type: String,
        enum: PLACE_ATTRIBUTE_ENUM
      }],
      default: []
    },

    // 2. Strict GeoJSON (Removed redundant root latitude/longitude)
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point"
      },
      coordinates: {
        type: [Number], // [longitude, latitude] - ALWAYS in this order
        required: true,
        validate: {
          validator: (value) => Array.isArray(value) && value.length === 2 && 
                                value[0] >= -180 && value[0] <= 180 && 
                                value[1] >= -90 && value[1] <= 90,
          message: "location.coordinates must be valid [longitude, latitude]"
        }
      }
    },
    
    address: { type: String, default: "" },
    operatingHours: { type: [operatingHoursSchema], default: [] }, // Array allows multiple shifts per day
    googleRating: { type: Number, default: 0, min: 0, max: 5 },
    googleReviews: { type: Number, default: 0, min: 0 },

    // 3. Removed binary indoor/outdoor flags. Write directly to this enum.
    environmentType: {
      type: String,
      enum: ["indoor", "outdoor", "mixed", "unknown"],
      default: "unknown"
    },
    
    environmentClassification: {
      type: environmentClassificationSchema,
      default: () => ({})
    },
    besideWater: { type: Boolean, default: false },
    description: { type: String, default: "" },
    
    // Semantic Search Fields
    aiSummary: { type: String, default: "" },
    aiKeywords: { type: [String], default: [] },
    
    imageUrl: { type: String, default: "" },
    tags: {
      type: [{
        type: String,
        enum: PLACE_TYPE_ENUM
      }],
      default: []
    },

    // 4. Bounded Review Array (Protects against 16MB document limit)
    // Only store the latest/most relevant text snippets for your NLP pipeline.
    reviews: { 
      type: [String], 
      default: [],
      validate: [arrayLimit, 'Exceeds the limit of 20 stored reviews for NLP context']
    },

    aspectScores: { type: aspectScoresSchema, default: () => ({}) },
    processingStatus: {
      type: String,
      enum: ["PENDING", "NLP_DONE", "FAILED"],
      default: "PENDING"
    }
  },
  { timestamps: true }
);

// Array limit validator for reviews
function arrayLimit(val) {
  return val.length <= 20; 
}

// 5. Optimized Indexes
// Standalone 2dsphere index for geoNear queries
placeSchema.index({ location: "2dsphere" });
// Compound index: Allows querying by type and location simultaneously
placeSchema.index({ location: "2dsphere", type: 1 }); 
// Sorting index: Good for "Top rated places overall"
placeSchema.index({ type: 1, googleRating: -1 });
// Operational indexes for your background workers
placeSchema.index({ processingStatus: 1 });
placeSchema.index({ environmentType: 1 });

module.exports = mongoose.model("Place", placeSchema);
