const axios = require("axios");

/**
 * Service to connect with the Python FastAPI microservice
 * for Indoor/Outdoor classification.
 */
class IndoorOutdoorService {
  constructor() {
    // URL of the Python microservice (default to localhost:8000)
    this.apiUrl = process.env.ML_SERVICE_URL || "http://localhost:8000/predict";
  }

  /**
   * Predicts if a place is indoor or outdoor based on reviews.
   * @param {string[]} reviews Array of text reviews
   * @returns {Promise<{indoor: boolean, outdoor: boolean, confidence: number}>}
   */
  async classify(reviews) {
    if (!reviews || reviews.length === 0) {
      return { indoor: false, outdoor: false, confidence: 0 };
    }

    try {
      const response = await axios.post(
        this.apiUrl,
        { reviews },
        { timeout: Number(process.env.ML_SERVICE_TIMEOUT_MS || 5000) }
      );

      return response.data;
    } catch (error) {
      const status = error.response?.status ? ` status=${error.response.status}` : "";
      const code = error.code ? ` code=${error.code}` : "";
      console.error(`[IndoorOutdoorService] Error calling ML service:${status}${code} ${error.message}`);
      // Fallback to default values if the ML service is down
      return { indoor: false, outdoor: false, confidence: 0 };
    }
  }
}

module.exports = new IndoorOutdoorService();
