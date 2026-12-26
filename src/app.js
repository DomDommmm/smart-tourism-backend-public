const express = require("express");
const path = require("path");
const cors = require("cors");
const morgan = require("morgan");
const rateLimit = require("express-rate-limit");
const cookieParser = require("cookie-parser");

const routes = require("./routes");
const errorMiddleware = require("./middlewares/error.middleware");
const logger = require("./config/logger");
const { PUBLIC_DIR } = require("./middlewares/upload.middleware");

const app = express();

const configureTrustProxy = () => {
  const trustProxy = process.env.TRUST_PROXY;
  if (!trustProxy) return;

  const normalizedTrustProxy = trustProxy.trim().toLowerCase();
  if (normalizedTrustProxy === "false" || normalizedTrustProxy === "0") return;

  if (normalizedTrustProxy === "true") {
    app.set("trust proxy", true);
    return;
  }

  const proxyHops = Number(normalizedTrustProxy);
  app.set("trust proxy", Number.isInteger(proxyHops) ? proxyHops : trustProxy);
};

configureTrustProxy();

const REDACTED_QUERY_FIELDS = new Set(["vnp_SecureHash", "vnp_SecureHashType"]);

const sanitizeRequestUrl = (req) => {
  try {
    const requestUrl = new URL(req.originalUrl || req.url, "http://localhost");

    for (const field of REDACTED_QUERY_FIELDS) {
      if (requestUrl.searchParams.has(field)) {
        requestUrl.searchParams.set(field, "[REDACTED]");
      }
    }

    return `${requestUrl.pathname}${requestUrl.search}`;
  } catch (_error) {
    return req.url;
  }
};

// ===== GLOBAL MIDDLEWARES =====

// Request Logger
app.use((req, res, next) => {
  logger.info(`${req.method} ${sanitizeRequestUrl(req)}`);
  next();
});

// CORS
const allowedOrigins = [
  process.env.FRONTEND_BASE_URL,
  process.env.CORS_ORIGIN,
  "http://localhost:5173"
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true
}));

// Body parser
app.use(express.json());
app.use(cookieParser());

// Logger
morgan.token("safe-url", sanitizeRequestUrl);
app.use(morgan(":method :safe-url :status :response-time ms - :res[content-length]"));

// Static assets for local community image uploads.
app.use(express.static(PUBLIC_DIR));
app.use("/uploads", express.static(path.join(PUBLIC_DIR, "uploads")));

// Rate Limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 phút
  max: Number(process.env.GLOBAL_RATE_LIMIT_MAX_REQUESTS) || 1000,
  message: "Too many requests from this IP"
});
app.use(limiter);

// ===== HEALTH CHECK =====
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "CARS API is running",
    timestamp: new Date().toISOString(),
    documentation: "POST http://localhost:3000/api/auth/login for getting token"
  });
});

// ===== ROUTES =====
app.use("/api", routes);

// ===== ERROR HANDLER =====
app.use(errorMiddleware);

module.exports = app;
