FLOW HOẠT ĐỘNG & MỤC ĐÍCH ROUTES & MIDDLEWARE

Project: CARS Recommendation System
Ngày: May 5, 2026

===================================================
PHẦN 1: REQUEST FLOW TỔNG QUÁT
===================================================

User Request
    ↓
Express Server (app.js)
    ↓
Global Middleware:
  1. CORS (cho phép cross-origin)
  2. Body Parser (parse JSON)
  3. Morgan Logger (ghi log request)
  4. Rate Limiter (kiểm tra số request)
    ↓
Routes/Router (index.js)
    ↓
Endpoint-Specific Middleware Stack:
  1. Rate Limit (reject ngay nếu vượt giới hạn)
  2. Auth (xác minh JWT token)
  3. Validation (kiểm tra parameters)
  4. Weather Context (lấy dữ liệu thời tiết)
    ↓
Controller (xử lý logic)
    ↓
Service Layer (tính toán)
    ↓
Response JSON
    ↓
Error Middleware (nếu có lỗi)
    ↓
User Response

===================================================
PHẦN 2: MIDDLEWARE - MỤC ĐÍCH & CHỈ TRÌNH
===================================================

MIDDLEWARE 1: rateLimit.middleware.js
────────────────────────────────────
Mục đích: Giới hạn số request từ mỗi IP

3 Loại Rate Limiter:
  1. recommendationLimiter: 20 requests / 15 minutes
  2. authLimiter: 5 requests / 15 minutes (chống brute force)
  3. heartbeatLimiter: 100 requests / 1 minute

Hàm chính:
  - rateLimit() từ express-rate-limit library
  - Kiểm tra IP address
  - Đếm số request trong time window
  - Trả về 429 Too Many Requests nếu vượt

Ví dụ:
  User gửi 21 requests trong 15 minutes
  → Request thứ 21 bị reject với 429 status
  → Message: "Too many requests, please try again later"

Lợi ích:
  ✓ Chống DDoS attack
  ✓ Chống brute force password
  ✓ Bảo vệ server khỏi quá tải

────────────────────────────────────

MIDDLEWARE 2: auth.middleware.js
────────────────────────────────────
Mục đích: Xác minh JWT token & load user info

Hàm chính: authenticateToken(req, res, next)

Flow:
  1. Đọc Authorization header: "Bearer <token>"
  2. Extract token từ "Bearer " prefix
  3. Verify token với JWT_SECRET
  4. Nếu token hợp lệ:
     - Giải mã payload → userId, email
     - Tìm user trong mock database
     - Load user preferences (8 tiêu chỉ từ 0-1)
     - Gắn req.user với toàn bộ thông tin user
     - Gọi next() → tiếp tục middleware chain
  5. Nếu token invalid/expired:
     - Trả về 401 Unauthorized
     - Message: "Invalid token"

Mock User Database:
  user_001:
    userId: "user_001"
    name: "Nguyen Van A"
    email: "user_001@example.com"
    preferences: [outdoor, indoor, food, cultural, shopping, beach, nightlife, mountain]

Data được gắn vào req:
  req.user = {
    userId: "user_001",
    name: "Nguyen Van A",
    email: "user_001@example.com",
    preferences: { outdoor: 0.8, indoor: 0.3, ... }
  }

Token Expiration:
  - Tạo: 24 hours validity
  - Expired: Cần login lại hoặc dùng refresh token
  - Refresh: POST /api/auth/refresh để lấy token mới

Lợi ích:
  ✓ Xác minh người dùng hợp lệ
  ✓ Load user preferences tự động
  ✓ Bảo mật endpoint (không có token → blocked)

────────────────────────────────────

MIDDLEWARE 3: validation.middleware.js
────────────────────────────────────
Mục đích: Kiểm tra query parameters hợp lệ

Hàm chính: validateRecommendationQuery(req, res, next)

Kiểm tra các field:
  1. lat (latitude)
     - Range: -90 to 90
     - Error: "Latitude must be between -90 and 90"
  
  2. lng (longitude)
     - Range: -180 to 180
     - Error: "Longitude must be between -180 and 180"
  
  3. radius (optional, default 5)
     - Range: 0.1 to 50 (km)
     - Error: "Radius must be between 0.1 and 50"

Validation Tool: Joi schema
  - Xây dựng schema với constraints
  - Validate req.query trước khi dùng
  - Trả error message rõ ràng bằng tiếng Việt

Flow nếu thành công:
  - Gắn req.validatedQuery với dữ liệu đã kiểm tra
  - Gọi next() → tiếp tục

Flow nếu thất bại:
  - Trả về 422 Unprocessable Entity
  - Message chi tiết về field nào sai

Ví dụ Error:
  {
    "error": "Latitude must be between -90 and 90"
  }

Lợi ích:
  ✓ Prevent invalid data
  ✓ Fail fast (lỗi ngay trước controller)
  ✓ Clear error messages

────────────────────────────────────

MIDDLEWARE 4: weatherContext.middleware.js
────────────────────────────────────
Mục đích: Lấy dữ liệu thời tiết & điều chỉnh trọng số

Hàm chính: weatherContextMiddleware(req, res, next)

Flow:
  1. Gọi fetchWeatherData() với lat/lng
  2. Weather API call (mock, có retry)
  3. Parse kết quả: condition, temperature, humidity, etc.
  4. Tính trọng số α, β, γ dựa trên weather condition
  5. Gắn vào req.weatherContext
  6. Gọi next()

Weather Conditions & Weights:

  CLEAR (Sunny):
    α = 0.20 (user preference 20%)
    β = 0.35 (google rating 35%)
    γ = 0.45 (distance 45%)
    → Outdoor places preferred
  
  RAINY:
    α = 0.50 (user preference 50%)
    β = 0.20 (google rating 20%)
    γ = 0.30 (distance 30%)
    → Indoor places preferred
  
  STORMY:
    α = 0.60 (user preference 60%)
    β = 0.15 (google rating 15%)
    γ = 0.25 (distance 25%)
    → Safety first (avoid outdoor)
  
  HIGH_UV:
    α = 0.40
    β = 0.25
    γ = 0.35
    → Balanced, suggest indoor options

Mock Weather Data:
  condition: "clear"
  temperature: 28.5
  humidity: 75
  rainfall: 0
  uvIndex: 5.5

Retry Logic (Exponential Backoff):
  Attempt 1: Wait 1000ms (1s)
  Attempt 2: Wait 2000ms (2s)
  Attempt 3: Wait 4000ms (4s)
  Nếu fail 3 lần → return default weather

Data được gắn vào req:
  req.weatherContext = {
    weather: { condition, temperature, humidity, ... },
    weights: { alpha, beta, gamma }
  }

Lợi ích:
  ✓ Dynamic recommendation based on weather
  ✓ Automatic weight adjustment
  ✓ Robust retry mechanism

────────────────────────────────────

MIDDLEWARE 5: error.middleware.js
────────────────────────────────────
Mục đích: Catch & handle tất cả errors

Hàm chính: errorHandler(err, req, res, next)

Error Types Handled:
  1. ValidationError (từ Joi)
     → HTTP 422 Unprocessable Entity
  2. AuthenticationError (invalid token)
     → HTTP 401 Unauthorized
  3. Generic Error
     → HTTP 500 Internal Server Error

Response Format:
  {
    "success": false,
    "error": "Error message",
    "statusCode": 422,
    "stack": "..." (chỉ ở development)
  }

Stack Trace:
  - Development mode: Hiển thị full stack trace
  - Production mode: Chỉ hiển thị error message

Lợi ích:
  ✓ Centralized error handling
  ✓ Consistent error response format
  ✓ Development debug info

===================================================
PHẦN 3: ROUTES - MỤC ĐÍCH & ENDPOINTS
===================================================

ROUTES FILE 1: src/routes/index.js
────────────────────────────────────
Mục đích: Route aggregator/router chính

```javascript
router.use("/auth", authRoutes);           // /api/auth/*
router.use("/recommend", recommendationRoutes); // /api/recommend/*
router.use("/heartbeat", heartbeatRoutes); // /api/heartbeat/*
router.use("/safety", safetyRoutes);       // /api/safety/*
```

Khi request đến /api/auth/login:
  1. index.js nhận request
  2. Match pattern "/auth" → chuyển đến authRoutes
  3. authRoutes tiếp nhận "/login"
  4. Tìm POST /login handler
  5. Gọi controller

────────────────────────────────────

ROUTES FILE 2: src/routes/auth.routes.js
────────────────────────────────────
Mục đích: Authentication endpoints

Endpoint 1: POST /api/auth/login
  Middleware: authLimiter (5/15min)
  Controller: authController.login
  Mục đích: Authenticate user, return JWT token

Endpoint 2: POST /api/auth/register
  Middleware: authLimiter (5/15min)
  Controller: authController.register
  Mục đích: Create new user account

Endpoint 3: POST /api/auth/refresh
  Middleware: authenticateToken, (no rate limiter)
  Controller: authController.refreshToken
  Mục đích: Refresh JWT token (valid 24h more)

Request Flow cho /api/auth/login:
  1. Rate Limiter: Kiểm tra <5 requests/15min
  2. Body Parser (global): Parse JSON → req.body
  3. Controller login():
     a. Validate email & password
     b. Find user in mock database
     c. Compare password
     d. Generate JWT token: jwt.sign({userId, email}, secret, {expiresIn: '24h'})
     e. Return token + user info
  4. Response: 200 OK với token

────────────────────────────────────

ROUTES FILE 3: src/routes/recommendation.routes.js
────────────────────────────────────
Mục đích: Location-based recommendations

Endpoint 1: GET /api/recommend/places
  Middleware Stack:
    1. recommendationLimiter (20/15min)
    2. authenticateToken
    3. validateRecommendationQuery
    4. weatherContextMiddleware
  Controller: getRecommendedPlaces

  Complete Request Flow:
    1. User: GET /api/recommend/places?lat=21&lng=105&radius=5
       Header: Authorization: Bearer <token>
    
    2. Rate Limiter: Check < 20 requests / 15 min
       ✗ If exceeded: Return 429
    
    3. Body Parser: (No body, already done)
    
    4. Auth Middleware:
       - Extract token: "Bearer xyz..." → "xyz..."
       - Verify JWT
       - Decode: {userId: "user_001", email: "..."}
       - Load user preferences from mock DB
       - req.user = {userId, name, email, preferences}
    
    5. Validation Middleware:
       - Check lat: 21 ✓ (range -90 to 90)
       - Check lng: 105 ✓ (range -180 to 180)
       - Check radius: 5 ✓ (range 0.1 to 50)
       - req.validatedQuery = {lat, lng, radius}
    
    6. Weather Context Middleware:
       - Call weather API mock
       - Result: {condition: "clear", temperature: 28.5, ...}
       - Calculate weights: α=0.2, β=0.35, γ=0.45
       - req.weatherContext = {weather, weights}
    
    7. Controller (getRecommendedPlaces):
       - Extract user, weather, location từ req
       - Call: getScoredPlaces(location, preferences, weather, options)
       - Service layer: Calculate scores for all places
       - Format response with metadata
    
    8. Response:
       {
         "success": true,
         "data": {
           "userId": "user_001",
           "weather": {...},
           "weights": {...},
           "recommendations": [...]
         }
       }

Endpoint 2: GET /api/recommend/places/:placeId
  Middleware Stack: Same as above
  Mục đích: Get detailed scoring for specific place
  
  Request: GET /api/recommend/places/place_001?lat=21&lng=105
  Response: Detailed breakdown của toàn bộ scoring

Endpoint 3: POST /api/recommend/feedback
  Middleware Stack: Same as above (need token)
  Mục đích: Save user feedback for ML training
  
  Body: {placeId, rating, clicked, visitedDuration}
  Response: feedbackId confirmation

────────────────────────────────────

ROUTES FILE 4: src/routes/safety.routes.js
────────────────────────────────────
Mục đích: Emergency & real-time tracking

Endpoint 1: POST /api/safety/heartbeat
  Middleware Stack:
    1. heartbeatLimiter (100/1min)
    2. authenticateToken
  Rate Limit: Highest (100/min) vì real-time

  Mục đích: Send periodic location update
  Body: {lat, lng, isMoving, speed, accuracy}
  Response: heartbeat confirmation + riskLevel

  Usage: Mobile app gửi mỗi 30 giây
  Risk Detection:
    - speed > 80 km/h → riskLevel: "high_speed"
    - speed ≤ 80 → riskLevel: "normal"

Endpoint 2: POST /api/safety/sos
  Middleware Stack:
    1. recommendationLimiter (20/15min)
    2. authenticateToken
  
  Mục đích: Emergency alert
  Body: {emergencyType, severity, description, lat, lng, emergencyContacts}
  Response: sosId + status "active"
  
  Emergency Types: accident, medical, safety
  Severity: 1-5 (5 = critical)
  
  Actions:
    a. Create SOS record
    b. sendEmergencyAlert() → notify police, ambulance
    c. notifyEmergencyContacts() → send SMS
    d. Return sosId for tracking

Endpoint 3: GET /api/safety/sos/:sosId
  Middleware: authenticateToken
  Mục đích: Check SOS status
  Response: {status, responders, updates timeline}

Endpoint 4: PUT /api/safety/sos/:sosId/cancel
  Middleware: authenticateToken
  Body: {reason}
  Mục đích: Cancel emergency request
  Response: {status: "cancelled"}

────────────────────────────────────

ROUTES FILE 5: src/routes/heartbeat.routes.js
────────────────────────────────────
Mục đích: Heartbeat statistics & history

Endpoint 1: GET /api/heartbeat/stats
  Middleware: authenticateToken
  Mục đích: Get user's heartbeat statistics
  
  Returns:
    - totalHeartbeats: 120
    - averageSpeed: 25.5 km/h
    - maxSpeed: 85 km/h
    - movingPercentage: 66.67%

Endpoint 2: GET /api/heartbeat/history
  Middleware: authenticateToken
  Query: ?limit=50&offset=0
  Mục đích: Get paginated heartbeat history
  
  Returns: Last 50 heartbeats (hoặc limit specified)

Endpoint 3: POST /api/heartbeat/clear
  Middleware: authenticateToken
  Mục đích: Clear all heartbeat data
  Response: {deletedRecords: 120}

===================================================
PHẦN 4: CONTROLLER - MỤC ĐÍCH & HÀM
===================================================

CONTROLLER 1: auth.controller.js
────────────────────────────────────

Hàm 1: login(req, res, next)
  Input: req.body = {email, password}
  
  Steps:
    1. Validate input (email & password exist)
    2. Find user in mock DB by email
    3. Compare password (mock: plain text)
    4. Generate JWT: jwt.sign({userId, email}, secret, {expiresIn: '24h'})
    5. Return token + user info
  
  Output: {success, data: {token, user, expiresIn}}

Hàm 2: register(req, res, next)
  Input: req.body = {name, email, password}
  
  Steps:
    1. Validate input
    2. Check if user exists (by email)
    3. If exists: Return 409 Conflict
    4. Create new user:
       - userId = "user_" + timestamp
       - Default preferences (0.5 mỗi field)
    5. Generate JWT token
    6. Return token + new user info
  
  Output: {success, data: {token, user, expiresIn}}

Hàm 3: refreshToken(req, res, next)
  Input: req.user = {userId, email} (from auth middleware)
  
  Steps:
    1. Verify user exists (from middleware)
    2. Generate new JWT token
    3. Return new token
  
  Output: {success, data: {token, expiresIn}}

────────────────────────────────────

CONTROLLER 2: recommendation.controller.js
────────────────────────────────────

Hàm 1: getRecommendedPlaces(req, res, next)
  Input:
    - req.user (from auth middleware)
    - req.weatherContext (from weather middleware)
    - req.validatedQuery (from validation middleware)
  
  Steps:
    1. Extract user info, weather, location
    2. Call service: getScoredPlaces(location, preferences, weather, options)
    3. Service returns sorted recommendations
    4. Format response with metadata:
       - userId, userName, userEmail
       - weather info
       - weights explanation
       - recommendations array
       - meta (totalResults, algorithm version)
    5. Send JSON response
  
  Output: 200 OK với recommendations list

Hàm 2: getPlaceDetails(req, res, next)
  Input: req.params.placeId, req.query (lat, lng)
  
  Steps:
    1. Find place by placeId
    2. Calculate individual scoring breakdown
    3. Return: name, location, details, recommendation, scoring breakdown
  
  Output: 200 OK với detailed place info

Hàm 3: saveFeedback(req, res, next)
  Input: req.body = {placeId, rating, clicked, visitedDuration}
  
  Steps:
    1. Validate rating (1-5)
    2. Create feedback record:
       - feedbackId = "fb_" + timestamp
       - userId từ req.user
       - timestamp
    3. In production: Save to MongoDB
    4. Return feedbackId
  
  Output: 201 Created với feedbackId

────────────────────────────────────

CONTROLLER 3: safety.controller.js
────────────────────────────────────

Hàm 1: sendHeartbeat(req, res, next)
  Input: req.body = {lat, lng, isMoving, speed, accuracy}
  
  Steps:
    1. Validate location & speed
    2. Detect high speed: speed > 80 → riskLevel: "high_speed"
    3. Record heartbeat (internal storage)
    4. Return confirmation
  
  Output: 200 OK với riskLevel & nextHeartbeatIn

Hàm 2: sendSOS(req, res, next)
  Input: req.body = {emergencyType, severity, description, lat, lng, emergencyContacts}
  
  Steps:
    1. Create SOS record: sosId = "sos_" + timestamp
    2. Call sendEmergencyAlert(sosRecord)
       - Log to dispatch system
       - Notify police/ambulance based on type
    3. Call notifyEmergencyContacts(sosRecord)
       - Send SMS to emergency contacts
    4. Return sosId + status "active"
  
  Output: 200 OK với sosId & contactsNotified count

Hàm 3: getSOSStatus(req, res, next)
  Input: req.params.sosId
  
  Steps:
    1. Find SOS record by sosId
    2. Return current status
    3. Return responder info
    4. Return update timeline
  
  Output: 200 OK với SOS details

Hàm 4: cancelSOS(req, res, next)
  Input: req.params.sosId, req.body.reason
  
  Steps:
    1. Find SOS record
    2. Update status: "cancelled"
    3. Record cancellation time & reason
    4. Notify responders to cancel dispatch
  
  Output: 200 OK với status "cancelled"

────────────────────────────────────

CONTROLLER 4: heartbeat.controller.js
────────────────────────────────────

Hàm 1: getHeartbeatStats(req, res, next)
  Input: req.user.userId
  
  Steps:
    1. Get user's heartbeat history
    2. Calculate statistics:
       - totalHeartbeats
       - averageSpeed (từ moving records)
       - maxSpeed
       - minSpeed
       - movingTime vs stationaryTime
    3. Return formatted stats
  
  Output: 200 OK với statistics

Hàm 2: getHeartbeatHistory(req, res, next)
  Input: req.query = {limit, offset}
  
  Steps:
    1. Get user's heartbeat history
    2. Apply pagination: slice(totalRecords - offset - limit, totalRecords - offset)
    3. Return paginated results
  
  Output: 200 OK với history array

Hàm 3: clearHeartbeatHistory(req, res, next)
  Input: req.user.userId
  
  Steps:
    1. Delete all heartbeat records for user
    2. Return deletedRecords count
  
  Output: 200 OK với confirmation

===================================================
PHẦN 5: SERVICE LAYER - MỤC ĐÍCH & HÀM
===================================================

SERVICE 1: recommendation.service.js
────────────────────────────────────

Hàm 1: getScoredPlaces(userLocation, userPreferences, weatherContext, options)
  Mục đích: Main recommendation algorithm
  
  Steps:
    1. Load all places (mock database)
    2. Hard filter: Remove unsuitable places
       - Closed places
       - Out of radius
       - Low rated (< 3.5 stars)
       - Weather incompatible
    3. Apply operating hours penalty
    4. Vector scoring: Calculate score for each place
       Formula: α*(U_pref*P_nlp) + β*R_google + γ*distanceDecay - penalty
    5. Sort by score descending
    6. Return top 10 places
  
  Output: Sorted array of scored places

Hàm 2: hardFilter(places, weatherContext, userLocation, radius)
  Mục đích: Remove unsuitable places before scoring
  
  Filters:
    - Remove outdoor places if stormy weather
    - Remove places outside radius
    - Remove closed places
    - Remove low-rated places
  
  Output: Filtered places array

Hàm 3: applyPenalties(places)
  Mục đích: Reduce scores based on operating hours
  
  Penalties:
    - Closing soon: -0.5
    - Limited hours: -0.3
    - Limited data: -0.2
  
  Output: Places với adjusted scores

Hàm 4: vectorScoring(places, userPreferences, weatherContext)
  Mục đích: Calculate final score for each place
  
  Formula Components:
    1. U_pref = dot_product(userVector, placeVector) / 8
    2. P_nlp = word matching score (mock: 0.7)
    3. R_google = googleRating / 5
    4. distanceDecay = 1 / (1 + (distance/50)²)
    5. penalty = operating hours adjustment
  
  Final Score: α*U_pref*P_nlp + β*R_google + γ*distanceDecay - penalty
  
  Output: Place with score property

===================================================
PHẦN 6: MIDDLEWARE CHAIN - COMPLETE FLOW EXAMPLE
===================================================

Request: GET /api/recommend/places?lat=21&lng=105 (without token)

Step-by-step:
  1. Client: Sends request without Authorization header
  
  2. Express app.js:
     - CORS middleware: ✓ Allow
     - Body parser: ✓ No body
     - Morgan: ✓ Log request
     - Global rate limiter: ✓ IP not exceeded
  
  3. Routes (index.js):
     - Match "/api/recommend" → call recommendationRoutes
  
  4. Recommendation routes:
     - Match GET "/places" → start middleware chain
  
  5. Middleware 1 - Rate Limit:
     ✓ recommendationLimiter
     - Check IP: <20 requests per 15 minutes
     - Call next()
  
  6. Middleware 2 - Auth:
     ✗ authenticateToken
     - Read req.headers.authorization
     - No header found
     - Return 401 Unauthorized
     - STOP: Error middleware catches this
  
  7. Error Middleware:
     - Detect 401 error
     - Format response: {success: false, error: "Missing authorization header"}
     - Send 401 response

Response:
  HTTP/1.1 401 Unauthorized
  {
    "success": false,
    "error": "Missing authorization header"
  }

────────────────────────────────────

Request: GET /api/recommend/places?lat=21&lng=105 (with valid token)

Step-by-step:
  1-4. Same as above
  
  5. Middleware 1 - Rate Limit:
     ✓ Pass
  
  6. Middleware 2 - Auth:
     ✓ authenticateToken
     - Header: "Bearer eyJ..."
     - Extract token: "eyJ..."
     - Verify JWT signature: ✓ Valid
     - Decode: {userId: "user_001", email: "..."}
     - Find user in mock DB: ✓ Found
     - Attach req.user with preferences
     - Call next()
  
  7. Middleware 3 - Validation:
     ✓ validateRecommendationQuery
     - Check lat: 21 ✓
     - Check lng: 105 ✓
     - Check radius: not provided → use default 5 ✓
     - Attach req.validatedQuery
     - Call next()
  
  8. Middleware 4 - Weather Context:
     ✓ weatherContextMiddleware
     - Call weather API mock
     - Get: {condition: "clear", temperature: 28.5}
     - Calculate weights: α=0.2, β=0.35, γ=0.45
     - Attach req.weatherContext
     - Call next()
  
  9. Middleware 5 - Error Middleware:
     - Skip (no error yet)
  
  10. Controller:
      ✓ getRecommendedPlaces
      - Extract all data from req
      - Call service: getScoredPlaces()
      - Format response
      - res.json({success: true, data: {...}})
  
  11. Response:
      HTTP/1.1 200 OK
      {
        "success": true,
        "data": {
          "userId": "user_001",
          "weather": {
            "condition": "clear",
            "temperature": 28.5
          },
          "weights": {
            "alpha": 0.2,
            "beta": 0.35,
            "gamma": 0.45
          },
          "recommendations": [
            {
              "id": "place_001",
              "name": "Phố Cổ Hà Nội",
              "recommendation": {
                "score": 8.2,
                "reason": "matches your outdoor preference"
              }
            }
          ]
        }
      }

===================================================
PHẦN 7: QUICK REFERENCE - MỤC ĐÍCH CỦA TỪNG LAYER
===================================================

app.js
  Mục đích: Khởi tạo Express app & global middleware
  Trách nhiệm: CORS, body parser, logging, global rate limit

index.js (Routes)
  Mục đích: Route aggregator
  Trách nhiệm: Chuyển request đến đúng route handler

auth.routes.js
  Mục đích: Authentication endpoints
  Trách nhiệm: /login, /register, /refresh

recommendation.routes.js
  Mục đích: Recommendation endpoints
  Trách nhiệm: /places, /places/:id, /feedback

safety.routes.js
  Mục đích: Safety & emergency endpoints
  Trách nhiệm: /heartbeat, /sos, /sos/:id, /sos/:id/cancel

heartbeat.routes.js
  Mục đích: Statistics endpoints
  Trách nhiệm: /stats, /history, /clear

────────────────────────────────────

Rate Limit Middleware
  Mục đích: Request throttling
  Trách nhiệm: Reject nếu vượt giới hạn

Auth Middleware
  Mục đích: User verification
  Trách nhiệm: Verify token, load user info

Validation Middleware
  Mục đích: Input validation
  Trách nhiệm: Check query/body parameters

Weather Context Middleware
  Mục đích: Data enrichment
  Trách nhiệm: Fetch weather, calculate weights

Error Middleware
  Mục đích: Error handling
  Trách nhiệm: Catch all errors, format response

────────────────────────────────────

Controllers
  Mục đích: Request orchestration
  Trách nhiệm: Coordinate middleware output → service input

Services
  Mục đích: Business logic
  Trách nhiệm: Algorithms, calculations, data processing

Models
  Mục đích: Data schema
  Trách nhiệm: Define data structure for MongoDB

Utils
  Mục đích: Helper functions
  Trách nhiệm: Reusable functions (distance calculation, etc.)

===================================================
