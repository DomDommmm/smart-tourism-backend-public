/**
 * Error Handling Middleware
 * Tất cả các lỗi từ route/middleware sẽ được catch ở đây
 */

const errorHandler = (err, req, res, next) => {
  // Log error
  console.error("Error:", {
    message: err.message,
    status: err.status || 500,
    stack: err.stack
  });

  // Determine status code
  const status = err.status || err.statusCode || 500;
  const message = err.message || "Internal Server Error";

  // Validation errors (Joi)
  if (err.details && Array.isArray(err.details)) {
    return res.status(400).json({
      success: false,
      message: "Validation Error",
      errors: err.details.map(detail => ({
        field: detail.context.label || detail.path.join("."),
        message: detail.message
      }))
    });
  }

  // JWT errors
  if (err.name === "JsonWebTokenError") {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token"
    });
  }

  if (err.name === "TokenExpiredError") {
    return res.status(401).json({
      success: false,
      message: "Token has expired"
    });
  }

  // Generic error response
  res.status(status).json({
    success: false,
    message: message,
    ...(process.env.NODE_ENV === "development" && { stack: err.stack })
  });
};

module.exports = errorHandler;
