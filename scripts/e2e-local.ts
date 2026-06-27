import "dotenv/config";
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { once } from "node:events";
import { AddressInfo } from "node:net";
import { closePool, query } from "../src/db/pool";
import { runMigrations } from "../src/db/migrate";
import { forwardDeliveryById } from "../src/forwarding/forwarder";
import { isHttpError } from "../src/http/errors";
import { hmacSha256Hex } from "../src/security/hmac";
import { readRawBody } from "../src/sepay/raw-body";
import { receiveSepayWebhook } from "../src/sepay/receive";

const DATABASE_URL =
  process.env.DATABASE_URL ?? "postgres://postgres:postgres@localhost:5433/sepay_gateway";
process.env.DATABASE_URL = DATABASE_URL;
process.env.NODE_ENV = "test";
process.env.SEPAY_AUTH_MODE = "HMAC_SHA256";
process.env.SEPAY_WEBHOOK_SECRET = "dev-sepay-secret";

interface MockCall {
  body: string;
  headers: IncomingMessage["headers"];
}

const mockCalls: MockCall[] = [];
let failNextForTransactionId: number | null = null;

const mockDownstream = createServer(async (req, res) => {
  const body = await readRawBody(req);
  mockCalls.push({ body, headers: req.headers });
  const parsed = JSON.parse(body) as { sepayTransactionId?: number };
  if (parsed.sepayTransactionId === failNextForTransactionId) {
    failNextForTransactionId = null;
    writeJson(res, 500, { received: false });
    return;
  }
  writeJson(res, 200, { received: true });
});

mockDownstream.listen(0);
await once(mockDownstream, "listening");
const mockPort = (mockDownstream.address() as AddressInfo).port;

process.env.ROUTES_JSON = JSON.stringify([
  {
    name: "sample",
    paymentCodePrefix: "TKF",
    targetUrl: `http://localhost:${mockPort}/internal/sepay`,
    profile: "normalized",
    signingSecret: "gateway-secret",
    timeoutMs: 5000,
    maxAttempts: 3
  }
]);

const gateway = createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/webhooks/sepay") {
    writeJson(res, 404, { success: false });
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const result = await receiveSepayWebhook(rawBody, req.headers);
    if (result.deliveryId) {
      await forwardDeliveryById(result.deliveryId);
    }
    writeJson(res, 200, { success: true });
  } catch (error) {
    if (isHttpError(error)) {
      writeJson(res, error.statusCode, {
        success: false,
        error: { code: error.code, message: error.message }
      });
      return;
    }
    writeJson(res, 500, { success: false });
  }
});

gateway.listen(0);
await once(gateway, "listening");
const gatewayPort = (gateway.address() as AddressInfo).port;
const gatewayUrl = `http://localhost:${gatewayPort}/webhooks/sepay`;

try {
  await runMigrations();
  await query("TRUNCATE webhook_deliveries, webhook_events RESTART IDENTITY CASCADE");

  const validPayload = makePayload(12345, "TKF20260627001");
  const first = await postSepay(gatewayUrl, validPayload);
  assert.equal(first.status, 200);
  assert.deepEqual(first.body, { success: true });
  assert.equal(mockCalls.length, 1);

  const duplicate = await postSepay(gatewayUrl, validPayload);
  assert.equal(duplicate.status, 200);
  assert.deepEqual(duplicate.body, { success: true });
  assert.equal(mockCalls.length, 1);

  const eventsCount = await query<{ count: string }>(
    "SELECT COUNT(*)::text AS count FROM webhook_events WHERE sepay_transaction_id = 12345"
  );
  assert.equal(eventsCount.rows[0]?.count, "1");

  const invalidHmac = await fetch(gatewayUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SePay-Timestamp": String(Math.floor(Date.now() / 1000)),
      "X-SePay-Signature": "sha256=bad"
    },
    body: validPayload
  });
  assert.equal(invalidHmac.status, 401);

  const invalidJson = await postSepay(gatewayUrl, "{");
  assert.equal(invalidJson.status, 400);

  const noRoute = await postSepay(gatewayUrl, makePayload(12346, "ZZZ20260627001"));
  assert.equal(noRoute.status, 200);
  const ignored = await query<{ status: string }>(
    "SELECT status FROM webhook_events WHERE sepay_transaction_id = 12346"
  );
  assert.equal(ignored.rows[0]?.status, "IGNORED_NO_ROUTE");

  failNextForTransactionId = 77777;
  const retryPayload = makePayload(77777, "TKF20260627077");
  const failedFirst = await postSepay(gatewayUrl, retryPayload);
  assert.equal(failedFirst.status, 200);
  const failedDelivery = await query<{ id: string; status: string }>(
    "SELECT id, status FROM webhook_deliveries WHERE status = 'FAILED' ORDER BY created_at DESC LIMIT 1"
  );
  assert.equal(failedDelivery.rows[0]?.status, "FAILED");

  await query("UPDATE webhook_deliveries SET next_retry_at = NOW() WHERE id = $1", [
    failedDelivery.rows[0]!.id
  ]);
  const retryResult = await forwardDeliveryById(failedDelivery.rows[0]!.id);
  assert.equal(retryResult.status, "DELIVERED");

  console.log(JSON.stringify({
    ok: true,
    gatewayUrl,
    mockCalls: mockCalls.length
  }));
} finally {
  gateway.close();
  mockDownstream.close();
  await closePool();
}

function makePayload(id: number, code: string): string {
  return JSON.stringify({
    id,
    gateway: "Vietcombank",
    transactionDate: "2024-07-02 11:08:33",
    accountNumber: "1017588888",
    subAccount: "",
    code,
    content: `${code} chuyen tien`,
    transferType: "in",
    description: "NGUYEN VAN A chuyen tien",
    transferAmount: 500000,
    accumulated: 105000000,
    referenceCode: `FT${id}`
  });
}

async function postSepay(url: string, body: string): Promise<{ status: number; body: unknown }> {
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = `sha256=${hmacSha256Hex(
    process.env.SEPAY_WEBHOOK_SECRET!,
    `${timestamp}.${body}`
  )}`;
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-SePay-Timestamp": timestamp,
      "X-SePay-Signature": signature
    },
    body
  });
  return {
    status: response.status,
    body: await response.json()
  };
}

function writeJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify(body));
}
