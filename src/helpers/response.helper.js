/**
 * Response Helper
 * Unified response format for all endpoints
 */

/**
 * Success response
 * @param {string} message
 * @param {any} data
 * @param {object} meta optional metadata
 * @returns {object}
 */
const success = (message = "Success", data = null, meta = {}) => {
  return {
    success: true,
    message,
    data,
    ...(Object.keys(meta).length > 0 && { meta })
  };
};

/**
 * Error response
 * @param {string} message
 * @param {object} error optional error details (not sent to client in production)
 * @returns {object}
 */
const error = (message = "Error") => {
  return {
    success: false,
    message
  };
};

/**
 * Paginated response
 * @param {string} message
 * @param {array} data
 * @param {number} total
 * @param {number} page
 * @param {number} limit
 * @returns {object}
 */
const paginated = (message, data, total, page = 1, limit = 10) => {
  return {
    success: true,
    message,
    data,
    pagination: {
      total,
      page: Number(page),
      limit: Number(limit),
      totalPages: Math.ceil(total / limit)
    }
  };
};

module.exports = {
  success,
  error,
  paginated
};
