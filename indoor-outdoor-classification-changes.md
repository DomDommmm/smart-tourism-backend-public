# Indoor/Outdoor Binary Classification Changes

## Muc tieu

Thay doi nay dua `Place.indoor` va `Place.outdoor` ve gia tri nhi phan `0 | 1`, dong thoi tach logic phan loai ra khoi recommendation runtime de code de mo rong, de bao tri va it phu thuoc giua cac module.

## Cac file da thay doi

- `src/models/place.model.js`
- `src/services/classification/indoorOutdoorClassifier.service.js`
- `src/services/classification/placeClassification.service.js`
- `seed.js`
- `.env.example`

## Thay doi trong Place model

`indoor` va `outdoor` khong con la Boolean. Hai field nay duoc chuan hoa thanh Number enum:

```js
indoor: 0 | 1
outdoor: 0 | 1
```

Them metadata moi:

```js
environmentType: "indoor" | "outdoor" | "mixed" | "unknown"

environmentClassification: {
  source: "manual" | "ml" | "rule" | "unknown",
  confidence: Number,
  modelVersion: String,
  classifiedAt: Date
}
```

Y nghia:

- `indoor = 1, outdoor = 0`: dia diem trong nha.
- `indoor = 0, outdoor = 1`: dia diem ngoai troi.
- `indoor = 1, outdoor = 1`: dia diem mixed, co ca khu trong nha va ngoai troi.
- `indoor = 0, outdoor = 0`: chua xac dinh.

Model cung co hook `pre("validate")` de:

- Dong bo GeoJSON `location` voi `latitude/longitude`.
- Tu suy ra `environmentType` tu `indoor/outdoor` neu field nay chua duoc set.

Hook validation duoc viet o dang synchronous middleware, khong dung `next`, de tuong thich voi runtime Mongoose hien tai.

## Service phan loai moi

Da them `src/services/classification/indoorOutdoorClassifier.service.js`.

Service nay gom cac nhiem vu:

- Chuan hoa moi ket qua ML/rule ve `0 | 1`.
- Tinh `environmentType` tu cap `indoor/outdoor`.
- Gan metadata `source`, `confidence`, `modelVersion`, `classifiedAt`.
- Uu tien manual value da co trong du lieu place neu `INDOOR_OUTDOOR_PREFER_MANUAL=true`.
- Goi Python ML service neu co review va dependency san sang.
- Fallback ve rule-based classifier neu ML service/dependency khong san sang hoac confidence thap.

Rule fallback dua tren:

- Loai dia diem (`workspace`, `shopping`, `shelter`, `nature`, `beach`, `mountain`).
- Keyword indoor/outdoor trong `name`, `description`, `tags`, `reviews`.

Thu tu phan loai mac dinh:

```text
manual indoor/outdoor trong place
  -> ML prediction neu khong co manual va confidence dat nguong
  -> rule fallback
  -> unknown
```

Ly do uu tien manual:

- `places.json` hien da co nhan `indoor/outdoor`.
- Seed khong bi phu thuoc vao Python ML service.
- Neu ML service offline, du lieu goc khong bi ghi de thanh `unknown`.
- Van co the tat uu tien manual bang `INDOOR_OUTDOOR_PREFER_MANUAL=false` neu sau nay muon ML override.

## Service cap Place

Da them `src/services/classification/placeClassification.service.js`.

Service nay la lop dieu phoi cho Place:

- `classifyPlaceData(placeData)`: phan loai object place truoc khi insert DB.
- `classifyAndUpdatePlace(placeId)`: phan loai va update mot place da ton tai trong MongoDB.
- `applyEnvironmentClassification(placeData, classification)`: apply ket qua vao object place.

Nho vay controller/seed/worker sau nay chi can phu thuoc vao service cap Place, khong can biet ML service hoat dong nhu the nao.

## Thay doi trong seed

`seed.js` khong con goi truc tiep:

```js
src/services/ai/indoor_outdoor.service.js
```

Thay vao do, seed goi:

```js
src/services/classification/placeClassification.service.js
```

Luon chay qua pipeline:

```text
places.json
  -> build base place
  -> ABSA aspect scores
  -> PlaceClassificationService
  -> ML classifier neu co
  -> rule fallback neu can
  -> insert MongoDB
```

## Ly do kien truc

Recommendation service khong goi ML service. No chi doc `place.indoor` va `place.outdoor` da luu trong database.

Dieu nay giup:

- Recommendation khong bi cham vi Python ML service.
- ML service offline khong lam hong API recommendation.
- Co the thay model ML bang rule/manual/another provider ma khong sua scoring.
- Co the chay phan loai trong seed, admin endpoint, worker hoac cron rieng.

## Bien moi truong moi

Da them vao `.env.example`:

```env
ML_SERVICE_URL=http://localhost:8000/predict
ML_SERVICE_TIMEOUT_MS=5000
INDOOR_OUTDOOR_CONFIDENCE_THRESHOLD=0.6
INDOOR_OUTDOOR_MODEL_VERSION=indoor-outdoor-v1
INDOOR_OUTDOOR_PREFER_MANUAL=true
```

`INDOOR_OUTDOOR_CONFIDENCE_THRESHOLD` quyet dinh khi nao chap nhan ket qua ML. Neu confidence thap hon threshold, service fallback ve rule result.

## Kiem tra da chay

Da chay cac kiem tra local khong can MongoDB/Python service:

```bash
node -e "require('./src/models/place.model'); require('./src/services/classification/indoorOutdoorClassifier.service'); require('./src/services/classification/placeClassification.service'); console.log('imports ok')"
```

Ket qua:

```text
imports ok
```

Da test rule classifier voi 3 case:

- Indoor cafe -> `indoor: 1`, `outdoor: 0`, `environmentType: "indoor"`.
- Beach park -> `indoor: 0`, `outdoor: 1`, `environmentType: "outdoor"`.
- Rooftop cafe -> `indoor: 1`, `outdoor: 1`, `environmentType: "mixed"`.

Da test Mongoose validate voi input boolean cu:

```text
indoor: true, outdoor: false -> indoor: 1, outdoor: 0, environmentType: "indoor"
```

Da test classification khong ghi DB tren `places.json`:

```text
total: 100
manual source: 100
indoor: 69
outdoor: 18
mixed: 13
unknown: 0
```

## Luu y

- Chua them admin endpoint de classify lai place da ton tai. Service `classifyAndUpdatePlace(placeId)` da san sang cho viec do.
- Chua chay `npm run seed` vi lenh nay can MongoDB va co the goi Python ML service neu dependency san sang.
- Neu `node_modules` thieu `axios`, service van import duoc va tu fallback ve rule classifier khi goi classification.
