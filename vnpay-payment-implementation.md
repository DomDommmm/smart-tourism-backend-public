# VNPay Payment Implementation

## Scope

Phase 1 implements the VNPay sandbox redirect flow for upgrading user accounts to paid plans.

Implemented:

- Create VNPay payment URL.
- Redirect user to VNPay sandbox.
- Handle VNPay return URL.
- Verify `vnp_SecureHash`.
- Update user role after successful payment.
- Store payment audit trail.
- Payment domain service for business rules and state transitions.
- Idempotent VNPay return handling.
- VNPay IPN/webhook synchronization.
- Fulfillment tracking.
- Strict create-url input validation.

Not implemented in this phase:

- Subscription expiration.
- Auto renewal.
- Refunds.
- Downgrade flow.

## Business Rules Applied

Source: `src/businessRule.md`.

- Available roles are `admin`, `user`, `plus`, `premium`.
- Only `plus` and `premium` can be purchased.
- Frontend sends `plan` and may send `billingPeriod`.
- `billingPeriod` is optional for backward compatibility and defaults to `monthly`.
- Backend owns pricing:
  - `plus` monthly: `20000` VND.
  - `plus` annually: `16000 * 12` VND.
  - `premium` monthly: `100000` VND.
  - `premium` annually: `80000 * 12` VND.
- `user` can buy `plus` or `premium`.
- `plus` can upgrade to `premium`.
- `premium` cannot buy `plus` or `premium` again.
- `admin` cannot use this purchase flow.
- Successful VNPay payment updates user role:
  - `plus` plan -> `role = plus`.
  - `premium` plan -> `role = premium`.
- Failed payment does not change user data.

## Files Added

- `src/models/payment.model.js`
- `src/services/payment/vnpay.service.js`
- `src/services/payment/payment.service.js`
- `src/controllers/payment.controller.js`
- `src/routes/payment.routes.js`
- `vnpay-payment-implementation.md`

## Files Updated

- `src/routes/index.js`
  - Mounted payment routes at `/api/payments`.

- `src/models/user.model.js`
  - Changed role enum to `user | plus | premium | admin`.

- App-user route authorization:
  - `src/routes/recommendation.routes.js`
  - `src/routes/group.routes.js`
  - `src/routes/heartbeat.routes.js`
  - `src/routes/safety.routes.js`
  - `src/routes/user.routes.js`
  - `src/routes/jobs.routes.js`

  Replaced `premium_user` with `plus` and `premium`.

- `src/middlewares/rateLimit.middleware.js`
  - Added `paymentLimiter`.

- `src/app.js`
  - Redacted VNPay secure hash fields from request logs.

- `.env.example`
  - Added VNPay and frontend payment redirect config.

- `API_TEST.http`
  - Added payment API examples.

## Architecture

Payment responsibilities are split by boundary:

- `payment.controller.js`
  - HTTP request/response only.
  - Delegates domain behavior to `payment.service.js`.

- `payment.service.js`
  - Owns payment business rules.
  - Validates create-url body and VNPay return payload.
  - Creates payment records.
  - Applies state transitions.
  - Updates user role after successful payment.
  - Makes return processing idempotent.

- `vnpay.service.js`
  - Owns VNPay-specific URL generation, signing, hash verification, and frontend redirect URL construction.

- `payment.model.js`
  - Persists transaction and fulfillment audit trail.

## New API Endpoints

### Create VNPay Payment URL

```http
POST /api/payments/vnpay/create-url
Authorization: Bearer <token>
Content-Type: application/json
```

Request:

```json
{
  "plan": "plus",
  "billingPeriod": "monthly"
}
```

or:

```json
{
  "plan": "premium",
  "billingPeriod": "monthly"
}
```

For backward compatibility, `billingPeriod` can be omitted and will default to `monthly`.

Response:

```json
{
  "success": true,
  "message": "VNPay payment URL created",
  "data": {
    "paymentId": "...",
    "txnRef": "PAY...",
    "plan": "plus",
    "amount": 20000,
    "currency": "VND",
    "status": "pending",
    "fulfillmentStatus": "not_started",
    "paymentUrl": "https://sandbox.vnpayment.vn/paymentv2/vpcpay.html?..."
  }
}
```

Frontend should redirect with:

```js
window.location.href = response.data.paymentUrl;
```

### VNPay Return URL

```http
GET /api/payments/vnpay/return
```

This endpoint is called by VNPay after payment.

It:

- Verifies `vnp_SecureHash`.
- Finds payment by `vnp_TxnRef`.
- Compares returned amount with stored amount.
- Updates payment status.
- Updates user role on success.
- Redirects to frontend success/fail page.

### VNPay IPN URL

```http
GET /api/payments/vnpay/ipn
```

This endpoint is called by VNPay server-to-server after payment.

It:

- Verifies `vnp_SecureHash`.
- Finds payment by `vnp_TxnRef`.
- Compares returned amount with stored amount.
- Applies the same shared payment state processor as Return URL.
- Handles duplicate and out-of-order callbacks idempotently.
- Returns VNPay IPN JSON response codes such as `00`, `01`, `02`, `04`, `97`, and `99`.

### Get Payment Detail

```http
GET /api/payments/:paymentId
Authorization: Bearer <token>
```

Owners can view their own payments. Admin can view all payments.

## State Transitions

Allowed payment status transitions in the domain service:

```text
pending -> paid
pending -> failed
pending -> expired
```

Current phase uses:

```text
pending -> paid
pending -> failed
```

`payment.service.js` also exposes `expirePendingPayment` for a future scheduled expiry job. This does not add a public API in Phase 1.

Terminal states are idempotent:

- A second callback for a `paid` payment redirects success and does not mutate state.
- A second callback for a `failed` payment redirects fail and does not mutate state.
- A successful callback cannot overwrite an already failed payment.
- A failed callback cannot overwrite an already paid payment.
- Expiry only mutates payments that are still `pending`.

## Fulfillment Tracking

Payment records include:

```js
fulfillmentStatus // not_started | applied | skipped | failed
fulfilledAt
failureReason
```

Successful payments update payment status and user role in a MongoDB transaction. This prevents the normal inconsistent state:

```text
Payment = paid
User.role = old role
```

## Environment Variables

```env
VNPAY_PAYMENT_URL=https://sandbox.vnpayment.vn/paymentv2/vpcpay.html
VNPAY_TMN_CODE=your_vnpay_tmn_code
VNPAY_HASH_SECRET=your_vnpay_hash_secret
VNPAY_RETURN_URL=http://localhost:3000/api/payments/vnpay/return
VNPAY_IPN_URL=http://localhost:3000/api/payments/vnpay/ipn
VNPAY_VERSION=2.1.0
VNPAY_LOCALE=vn
VNPAY_ORDER_TYPE=other
FRONTEND_BASE_URL=http://localhost:5173
FRONTEND_PAYMENT_SUCCESS_URL=/payment/success
FRONTEND_PAYMENT_FAIL_URL=/payment/fail
```

For production, update at least:

```env
VNPAY_PAYMENT_URL=https://pay.vnpay.vn/vpcpay.html
VNPAY_TMN_CODE=<production_tmn_code>
VNPAY_HASH_SECRET=<production_hash_secret>
VNPAY_RETURN_URL=https://your-api-domain.com/api/payments/vnpay/return
VNPAY_IPN_URL=https://your-api-domain.com/api/payments/vnpay/ipn
FRONTEND_BASE_URL=https://your-frontend-domain.com
```

## Security Notes

- `VNPAY_HASH_SECRET` stays on backend only.
- Frontend never sends `amount`.
- Backend validates plan and determines amount.
- Unknown request body fields are rejected.
- Payment create endpoint requires JWT.
- Admin is blocked at route level for create-url.
- Return endpoint does not require JWT because VNPay redirects directly to backend; it is protected by `vnp_SecureHash` verification and persisted payment matching.
- Request logging redacts `vnp_SecureHash` and `vnp_SecureHashType`.
- Tampered query params fail hash verification.
- Amount mismatch does not update user role.
- Malformed return payloads redirect fail and do not mutate payment state.

## Verification Performed

Ran import checks:

```bash
node -e "require('dotenv').config(); require('./src/models/payment.model'); require('./src/services/payment/vnpay.service'); require('./src/services/payment/payment.service'); require('./src/controllers/payment.controller'); require('./src/routes/payment.routes'); require('./src/routes'); console.log('payment imports ok')"
```

Ran payment validation checks:

```text
payment validation checks ok
```

Ran request-log redaction smoke check:

```text
log sanitization smoke check ok
```

Ran integration checks against the configured MongoDB and Express app:

```text
payment integration checks ok
```

Covered cases:

- `user` creates Plus payment URL and backend returns amount `20000`.
- Unknown body fields are rejected.
- Invalid plan is rejected.
- `plus` cannot buy Plus again.
- `plus` can create Premium upgrade payment.
- `premium` cannot buy Premium again.
- `admin` is blocked at route level.
- Successful VNPay return marks payment `paid`, fulfillment `applied`, and upgrades role.
- Duplicate failed callback after paid does not mutate state.
- Failed VNPay return marks payment `failed`, fulfillment `skipped`, and does not upgrade role.
- Duplicate success callback after failed does not mutate state.
- Amount mismatch marks payment `failed` and does not upgrade role.
- Direct domain-service expiry changes only `pending` payments to `expired`.
