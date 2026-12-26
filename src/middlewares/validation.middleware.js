const Joi = require("joi");

const validateRequest = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body || req.query);
    if (error) {
      return res.status(400).json({
        success: false,
        message: "Validation Error",
        details: error.details.map(d => d.message)
      });
    }
    next();
  };
};

// Common Schemas
const schemas = {
  recommendation: Joi.object({
    lat: Joi.number().min(-90).max(90).required(),
    lng: Joi.number().min(-180).max(180).required(),
    radius: Joi.number().min(1).max(100).default(10),
    intent: Joi.string().valid("study", "dating", "coffee", "nightlife", "family").default("coffee")
  })
};

module.exports = {
  validateRequest,
  schemas
};
