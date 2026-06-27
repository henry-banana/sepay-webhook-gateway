# SePay Webhook Gateway

Generic SePay webhook gateway for Vercel. It receives SePay transaction
webhooks, verifies authenticity, stores raw events, deduplicates by SePay
transaction `id`, routes by payment-code prefix, and forwards to downstream
projects.

Tickefy is supported as one forwarding profile, but the gateway is not
Tickefy-specific.

## Source Contracts

This implementation follows the official SePay docs:

- Webhook programming flow: https://docs.sepay.vn/lap-trinh-webhooks.html
- Payload, success response, retry, and deduplication: https://docs.sepay.vn/tich-hop-webhooks.html
- Developer integration guide: https://developer.sepay.vn/vi/sepay-webhooks/tich-hop-webhook
- Payment-code extraction: https://developer.sepay.vn/vi/sepay-webhooks/cau-hinh-ma-thanh-toan
- Authentication: https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc
- Security: https://developer.sepay.vn/vi/sepay-webhooks/bao-mat
- Monitoring and replay: https://developer.sepay.vn/vi/sepay-webhooks/giam-sat
- Error/retry handling: https://developer.sepay.vn/vi/sepay-webhooks/xu-ly-loi
- Reconciliation: https://developer.sepay.vn/vi/sepay-webhooks/doi-soat-giao-dich
- Test mode: https://developer.sepay.vn/vi/sepay-webhooks/test-mode/bat-dau-nhanh

## Runtime

- Node.js 20+
- TypeScript
- Vercel Node.js Functions
- PostgreSQL via `DATABASE_URL`

## Quick Start

### 1. Tạo Neon database (free)

1. Vào https://console.neon.tech → Sign up (free)
2. Tạo project mới → copy **Connection string** (format `postgres://user:pass@host.neon.tech/dbname?sslmode=require`)

### 2. Setup local

```powershell
cd "D:\Workspace\1. Study\courses-fit-hcmus\3rd-year\tkpm\project1-tkpm\sepay-webhook-gateway"
npm install
Copy-Item .env.example .env
# Điền DATABASE_URL (Neon connection string), SEPAY_WEBHOOK_SECRET, TICKEFY_PAYMENT_CALLBACK_SECRET
npm run db:migrate   # Chạy migration lên Neon
npm test             # Unit tests (không cần DB)
```

### 3. Chạy local với ngrok (để test SePay sandbox)

```powershell
# Terminal 1: chạy gateway
npx vercel dev
# → Gateway listen tại localhost:3000

# Terminal 2: tạo tunnel
ngrok http 3000
# → Copy URL dạng https://abc.ngrok-free.app
# → Cấu hình trên SePay Dashboard: https://abc.ngrok-free.app/webhooks/sepay
```

Public webhook path:

```txt
/webhooks/sepay
```

Vercel rewrites this to:

```txt
/api/webhooks/sepay
```

## Environment

Required:

```env
DATABASE_URL=postgres://postgres:postgres@localhost:5433/sepay_gateway
SEPAY_AUTH_MODE=HMAC_SHA256
SEPAY_WEBHOOK_SECRET=replace-with-sepay-secret
ADMIN_TOKEN=replace-with-admin-token
CRON_SECRET=replace-with-cron-secret
```

Generic route:

```env
ROUTES_JSON='[{"name":"sample","paymentCodePrefix":"SPY","targetUrl":"https://example.com/internal/sepay","profile":"normalized","signingSecret":"replace-me","timeoutMs":5000,"maxAttempts":4}]'
```

Tickefy route fallback when `ROUTES_JSON` is empty:

```env
TICKEFY_PAYMENT_CODE_PREFIX=TKF
TICKEFY_PAYMENT_WEBHOOK_URL=https://tickefy.example.com/api/payments/callback
TICKEFY_PAYMENT_CALLBACK_SECRET=replace-with-tickefy-secret
```

## Inbound SePay Contract

```http
POST /webhooks/sepay
Content-Type: application/json
X-SePay-Timestamp: <unix_seconds>
X-SePay-Signature: sha256=<hex>
```

HMAC data:

```txt
timestamp + "." + rawBody
```

Accepted or duplicate valid event:

```json
{"success": true}
```

Invalid auth returns `401`. Invalid JSON/payload returns `400`.

## Forwarding Profiles

### normalized

For generic consumers. Body includes normalized fields and `rawPayload`.

Headers:

```txt
X-Webhook-Gateway-Event-Id: sepay_<id>
X-Webhook-Gateway-Timestamp: <unix_seconds>
X-Webhook-Gateway-Signature: sha256=<hmac>
```

Signature data:

```txt
eventId + "." + timestamp + "." + rawJsonBody
```

### tickefy-payment-callback

For the current Tickefy `payment-service` callback:

```json
{
  "gatewayOrderId": "TKF20260627001",
  "gatewayTransactionId": "92704",
  "status": "SUCCESS",
  "amount": 500000,
  "signature": "<hex>"
}
```

Signature data:

```txt
gatewayOrderId + "|" + gatewayTransactionId + "|" + status + "|" + amount
```

## Verification

```powershell
npm test         # Unit tests (HMAC, payload, routes, forwarding)
npm run typecheck
npm run lint
npm audit --omit=dev
npm run db:migrate   # Chạy migration lên DB (idempotent)
```

> **Lưu ý:** `e2e:local` yêu cầu PostgreSQL local, không cần chạy nếu đã dùng Neon.

## Vercel Deployment

1. Tạo Neon project tại https://console.neon.tech (free tier đủ dùng).
2. Copy connection string → set `DATABASE_URL` và `DATABASE_SSL=true` trên Vercel.
3. Set các env vars còn lại trên Vercel: `SEPAY_AUTH_MODE`, `SEPAY_WEBHOOK_SECRET`, `ADMIN_TOKEN`, `CRON_SECRET`, `TICKEFY_PAYMENT_WEBHOOK_URL`, `TICKEFY_PAYMENT_CALLBACK_SECRET`.
4. Deploy repo lên Vercel:

```bash
npx vercel --prod
```

5. Chạy migration lên Neon:

```powershell
# Điền DATABASE_URL của Neon vào .env trước
npm run db:migrate
```

6. Cấu hình SePay webhook URL:

```txt
https://<vercel-domain>/webhooks/sepay
```

7. Dùng SePay Dashboard → **Giả lập giao dịch** để test trước khi chạy tiền thật.

## Operational Notes

- SePay can retry failed endpoint responses, but this gateway stores first and
  ACKs valid events quickly. Downstream failures are handled by retry cron.
- Duplicate SePay `id` values are idempotent and do not forward again by
  default.
- Money-out events are stored and ignored unless a route explicitly opts in.
- Raw payload is stored in PostgreSQL for audit/debug; it is not logged.
