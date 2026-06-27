import assert from "node:assert/strict";
import test from "node:test";
import { buildForwardRequest } from "../../src/forwarding/build";
import type { RouteConfig } from "../../src/routes/routes";
import { hmacSha256Hex } from "../../src/security/hmac";
import type { SepayNormalizedEvent } from "../../src/sepay/normalize";

const event: SepayNormalizedEvent = {
  eventId: "sepay_92704",
  provider: "SEPAY",
  providerEventId: "sepay_92704",
  sepayTransactionId: 92704,
  gateway: "Vietcombank",
  accountNumber: "1017588888",
  subAccount: "",
  paymentCode: "TKF20260627001",
  transferType: "in",
  amount: 5000000,
  currency: "VND",
  referenceCode: "FT24012345678",
  content: "TKF20260627001 chuyen tien",
  description: "",
  transactionDate: "2024-07-02 11:08:33",
  occurredAt: "2024-07-02T04:08:33.000Z",
  receivedAt: "2026-06-27T10:00:00.000Z",
  rawPayload: {
    id: 92704,
    gateway: "Vietcombank",
    transactionDate: "2024-07-02 11:08:33",
    accountNumber: "1017588888",
    subAccount: "",
    code: "TKF20260627001",
    content: "TKF20260627001 chuyen tien",
    transferType: "in",
    description: "",
    transferAmount: 5000000,
    accumulated: 105000000,
    referenceCode: "FT24012345678"
  }
};

test("buildForwardRequest_whenTickefyProfile_thenSignsCallbackPayload", () => {
  const route: RouteConfig = {
    name: "tickefy",
    paymentCodePrefix: "TKF",
    targetUrl: "https://tickefy.example.com/api/payments/callback",
    profile: "tickefy-payment-callback",
    signingSecret: "tickefy-secret",
    timeoutMs: 5000,
    maxAttempts: 4,
    allowMoneyOut: false,
    allowContentFallback: false
  };

  const request = buildForwardRequest(route, event);
  const body = JSON.parse(request.body) as {
    gatewayOrderId: string;
    gatewayTransactionId: string;
    status: string;
    amount: number;
    signature: string;
  };

  assert.equal(body.gatewayOrderId, "TKF20260627001");
  assert.equal(body.gatewayTransactionId, "92704");
  assert.equal(body.status, "SUCCESS");
  assert.equal(body.amount, 5000000);
  assert.equal(
    body.signature,
    hmacSha256Hex("tickefy-secret", "TKF20260627001|92704|SUCCESS|5000000")
  );
});

test("buildForwardRequest_whenNormalizedProfile_thenSignsGatewayHeaders", () => {
  const route: RouteConfig = {
    name: "sample",
    paymentCodePrefix: "TKF",
    targetUrl: "https://example.com/internal/sepay",
    profile: "normalized",
    signingSecret: "gateway-secret",
    timeoutMs: 5000,
    maxAttempts: 4,
    allowMoneyOut: false,
    allowContentFallback: false
  };

  const request = buildForwardRequest(route, event, 1_720_000_000);
  const expected = hmacSha256Hex(
    "gateway-secret",
    `sepay_92704.1720000000.${request.body}`
  );

  assert.equal(request.headers["X-Webhook-Gateway-Event-Id"], "sepay_92704");
  assert.equal(request.headers["X-Webhook-Gateway-Timestamp"], "1720000000");
  assert.equal(request.headers["X-Webhook-Gateway-Signature"], `sha256=${expected}`);
});
