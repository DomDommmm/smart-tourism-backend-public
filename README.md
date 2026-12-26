# Smart Tourism System - Backend Services

[Frontend](https://github.com/DomDommmm/smart-tourism-frontend-public) · [10 địa điểm giả lập](places.example.json)

Bản công khai của dự án nhóm chỉ kèm dữ liệu minh họa. Tệp mẫu không tự động nạp vào MongoDB.

Đây là mã nguồn phía Backend của hệ thống gợi ý địa điểm du lịch thông minh, được xây dựng theo kiến trúc phân lớp nhằm đảm bảo tính mở rộng và dễ bảo trì.

## Tech Stack
Runtime: Node.js

Framework: Express.js

Database: MongoDB (Mongoose ODM)

Auth: JWT (JSON Web Token)

Validation: Joi

External APIs: OpenWeatherMap API, Google Places API (Simulated)

 ## Backend Architecture
Dự án được tổ chức theo mô hình Service-Oriented Architecture, tách biệt hoàn toàn các tầng xử lý:

Routes: Định nghĩa các điểm cuối (Endpoints) của API.

Middlewares: Xử lý tiền kỳ bao gồm Auth, Validation, và Weather Context.

Controllers: Điều phối luồng dữ liệu giữa Request và Service.

Services: Chứa logic nghiệp vụ cốt lõi như Scoring Engine và NLP Features.

Utils: Các hàm tiện ích dùng chung như Haversine distance hay Normalization.

Core Logic: Context-Aware Scoring
Hệ thống xếp hạng địa điểm dựa trên schema Place mới:

- `location.coordinates`: GeoJSON `[longitude, latitude]`.
- `type`: mảng loại địa điểm, dùng cho filter.
- `aspectScores`: điểm khía cạnh `wifi`, `quiet`, `spacious`, `service`, `view`, `food_quality`, `ambiance`.
- `tags`/`aiKeywords`: tag động từ crawler hoặc AI, được dùng trong tag preference scoring.
- `environmentType`: `indoor`, `outdoor`, `mixed`, `unknown`, dùng cho weather penalty/reasons.

Các thành phần scoring:

- Preference Score: kết hợp `aspectScores` với `tags`, `type`, `aiKeywords`.
- Intent NLP Score: độ phù hợp giữa intent và các aspect.
- Google Rating: điểm đánh giá cộng đồng, chuẩn hóa về 0-1.
- Distance Decay: ưu tiên các địa điểm gần người dùng hơn.
- Weather/Open penalty: phạt theo thời tiết, môi trường và giờ mở cửa.

Công thức tổng quát:

`Score = α * preference + β * rating + γ * distance - penalty`

Trong đó `α = preference`, `β = rating`, `γ = distance`. Các trọng số thay đổi theo thời tiết; ví dụ mưa/bão tăng trọng số distance và penalty cho địa điểm không có môi trường trong nhà.

Getting Started
1. Cài đặt

Bash
npm install
2. Cấu hình môi trường

Tạo file .env từ mẫu .env.example và điền các thông tin sau:

PORT: Cổng chạy server.

MONGO_URI: Đường dẫn kết nối cơ sở dữ liệu MongoDB.

WEATHER_API_KEY: API Key để lấy dữ liệu thời tiết thực tế.

3. Chạy ứng dụng

Bash
# Chế độ phát triển (Development)
npm run dev

# Chế độ Production
npm start

## User Prompt Intent Analysis

`POST /api/recommend/analyze-intent` converts a natural-language place request into:

- `vibe`: desired aspect scores from `0` to `1`.
- `requiredTags`: required place types restricted to `PLACE_TYPE_ENUM`.

The endpoint requires authentication and a local Ollama instance configured with
`OLLAMA_URL` and `OLLAMA_INTENT_MODEL`.

Example request:

```json
{
  "prompt": "Find me a quiet place with strong wifi where I can work"
}
```

Example response data:

```json
{
  "vibe": {
    "quiet": 0.95,
    "wifi": 0.95,
    "spacious": 0.65,
    "service": 0.5,
    "view": 0.5,
    "food_quality": 0.5,
    "ambiance": 0.6
  },
  "requiredTags": ["workspace"]
}
```

API Testing
Bạn có thể sử dụng file API_TEST.http đính kèm trong thư mục gốc để thực hiện các test case trực tiếp trên VS Code (yêu cầu cài đặt extension REST Client) hoặc Import toàn bộ vào Postman để kiểm thử.
