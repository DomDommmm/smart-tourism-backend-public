/**
 * Retry Service
 * Provides a generic retry mechanism with Exponential Backoff
 */

/**
 * Executes a function with retries
 * @param {Function} fn - The async function to execute
 * @param {Object} options - Retry options
 * @param {number} options.maxRetries - Maximum number of retries (default: 3)
 * @param {number} options.baseDelay - Base delay in ms (default: 1000)
 * @param {Function} options.onRetry - Callback on each retry attempt
 */
const withRetry = async (fn, options = {}) => {
  const {
    maxRetries = 3,
    baseDelay = 1000,
    onRetry = (err, attempt) => console.warn(`Retry attempt ${attempt} due to: ${err.message}`)
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      
      if (attempt < maxRetries) {
        const delay = baseDelay * Math.pow(2, attempt); // Exponential Backoff
        onRetry(error, attempt + 1);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }

  throw new Error(`Task failed after ${maxRetries + 1} attempts. Last error: ${lastError.message}`);
};

module.exports = {
  withRetry
};
