# AGENTS.md - sepay-webhook-gateway

This repo is the SePay webhook gateway. It is a generic HTTP webhook receiver
for SePay transaction events, deployable to Vercel as Node.js/TypeScript
serverless functions. Tickefy is only one downstream route/profile.

## Critical Workflow

1. Present or follow an approved plan before changing files.
2. Edit only this repo for this gateway task.
3. Do not log secrets or raw webhook bodies.
4. Do not claim completion without fresh verification output.
5. Required local gates:
   - `npm test`
   - `npm run typecheck`
   - `npm run lint`
   - `npm audit --omit=dev`
   - `npm run db:migrate`
   - `npm run e2e:local`

## Project Identity

- Runtime: Vercel Node.js Functions
- Language: TypeScript
- Node: 20+ recommended
- DB: PostgreSQL via `DATABASE_URL`
- Public webhook URL: `/webhooks/sepay`

## Webhook Processing Order

Do not change this order:

```txt
POST /webhooks/sepay
  1. Read raw request body as text.
  2. Verify SePay auth using raw body.
     - HMAC: HMAC_SHA256(secret, timestamp + "." + rawBody)
     - API key: Authorization: Apikey <key>
  3. Parse and validate JSON payload.
  4. Insert `webhook_events` using unique SePay transaction id.
  5. Return HTTP 200 body {"success": true} for new or duplicate valid events.
  6. Forward to downstream route asynchronously or by retry cron.
```

Invalid auth returns `401`. Invalid JSON/payload returns `400`. Valid duplicates
must return `{"success": true}` and must not forward again by default.

## Package Structure

```txt
api/
  webhooks/sepay.ts
  health.ts
  admin/events.ts
  admin/replay.ts
  cron/retry.ts
src/
  config/
  db/
  forwarding/
  http/
  routes/
  security/
  sepay/
scripts/
tests/
migrations/
```

## Security Rules

- Validate all inbound payloads at the edge.
- Use parameterized SQL only.
- Use constant-time comparison for HMAC/API keys.
- Keep secrets in environment variables only.
- Admin and cron endpoints require tokens.
- Do not expose stack traces to clients.
- Do not accept user-provided target URLs. Routes come from environment config.
- Production route target URLs must use HTTPS.

## SePay Rules

- Preserve raw body for HMAC; never parse and stringify before verification.
- `id` is the deduplication key.
- `code` is the payment code extracted by SePay from transfer content.
- Route by payment-code prefix.
- Store money-out events, but ignore them for payment success unless a route opts in.
- Accepted webhook response must be exactly JSON success semantics:
  `{"success": true}` with HTTP `200`.

## Forwarding Profiles

### normalized

Generic downstream event. Gateway signs:

```txt
signingData = eventId + "." + timestamp + "." + rawJsonBody
X-Webhook-Gateway-Signature = sha256=<hex>
```

### tickefy-payment-callback

Adapter for the existing Tickefy payment-service callback contract:

```json
{
  "gatewayOrderId": "<SePay code>",
  "gatewayTransactionId": "<SePay id>",
  "status": "SUCCESS",
  "amount": 500000,
  "signature": "<hex>"
}
```

Signature data:

```txt
gatewayOrderId + "|" + gatewayTransactionId + "|" + status + "|" + amount
```

## Environment Variables

Required:

- `DATABASE_URL`
- `SEPAY_AUTH_MODE` (`HMAC_SHA256`, `API_KEY`, or `NONE`)
- `SEPAY_WEBHOOK_SECRET` for HMAC
- `SEPAY_API_KEY` for API key mode
- `ADMIN_TOKEN`
- `CRON_SECRET`
- `ROUTES_JSON` or Tickefy route vars

Tickefy route fallback:

- `TICKEFY_PAYMENT_WEBHOOK_URL`
- `TICKEFY_PAYMENT_CALLBACK_SECRET`
- `TICKEFY_PAYMENT_CODE_PREFIX`

## Files To Review Before Changing

- `src/sepay/receive.ts` - webhook order of operations
- `src/security/hmac.ts` - HMAC and constant-time compare
- `src/forwarding/build.ts` - downstream wire contracts
- `migrations/*.sql` - append-only once applied
