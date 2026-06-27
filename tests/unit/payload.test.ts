import assert from "node:assert/strict";
import test from "node:test";
import { HttpError } from "../../src/http/errors";
import { normalizeSepayEvent, parseSepayTransactionDate } from "../../src/sepay/normalize";
import { parseSepayPayload } from "../../src/sepay/payload";

test("parseSepayPayload_whenNullableFields_thenPreservesNullAndEmptyString", () => {
  const payload = parseSepayPayload(JSON.stringify({
    id: 92704,
    gateway: "Vietcombank",
    transactionDate: "2024-07-02 11:08:33",
    accountNumber: "1017588888",
    subAccount: "",
    code: null,
    content: "SEVN63DC8E5C chuyen tien",
    transferType: "in",
    description: null,
    transferAmount: 5000000,
    accumulated: 105000000,
    referenceCode: "FT24012345678"
  }));

  assert.equal(payload.subAccount, "");
  assert.equal(payload.code, null);
  assert.equal(payload.description, null);
});

test("parseSepayPayload_whenInvalidJson_thenThrowsHttp400", () => {
  assert.throws(
    () => parseSepayPayload("{"),
    (error) => error instanceof HttpError && error.statusCode === 400
  );
});

test("normalizeSepayEvent_whenTransferIn_thenMapsAmountAndProviderIds", () => {
  const payload = parseSepayPayload(JSON.stringify({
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
  }));

  const event = normalizeSepayEvent(payload, new Date("2026-06-27T10:00:00Z"));

  assert.equal(event.eventId, "sepay_92704");
  assert.equal(event.providerEventId, "sepay_92704");
  assert.equal(event.amount, 5000000);
  assert.equal(event.paymentCode, "TKF20260627001");
  assert.equal(event.transferType, "in");
});

test("parseSepayTransactionDate_whenVietnamLocalFormat_thenReturnsIso", () => {
  assert.equal(
    parseSepayTransactionDate("2024-07-02 11:08:33"),
    "2024-07-02T04:08:33.000Z"
  );
});
