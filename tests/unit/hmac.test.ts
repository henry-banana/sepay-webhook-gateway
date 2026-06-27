import assert from "node:assert/strict";
import test from "node:test";
import { hmacSha256Hex, verifySepayHmac } from "../../src/security/hmac";
import { parseApiKeyAuthorization } from "../../src/security/auth";

test("verifySepayHmac_whenValidSignature_thenReturnsTrue", () => {
  const rawBody = '{"id":92704,"transferAmount":5000000}';
  const secret = "test-secret";
  const timestamp = 1_720_000_000;
  const signature = `sha256=${hmacSha256Hex(secret, `${timestamp}.${rawBody}`)}`;

  const result = verifySepayHmac({
    rawBody,
    signatureHeader: signature,
    timestampHeader: String(timestamp),
    secret,
    toleranceSeconds: 300,
    nowSeconds: timestamp
  });

  assert.equal(result, true);
});

test("verifySepayHmac_whenWrongSecret_thenReturnsFalse", () => {
  const rawBody = '{"id":92704}';
  const timestamp = 1_720_000_000;
  const signature = `sha256=${hmacSha256Hex("right-secret", `${timestamp}.${rawBody}`)}`;

  assert.equal(
    verifySepayHmac({
      rawBody,
      signatureHeader: signature,
      timestampHeader: String(timestamp),
      secret: "wrong-secret",
      toleranceSeconds: 300,
      nowSeconds: timestamp
    }),
    false
  );
});

test("verifySepayHmac_whenModifiedBody_thenReturnsFalse", () => {
  const originalBody = '{"id":92704}';
  const modifiedBody = '{"id":92705}';
  const secret = "test-secret";
  const timestamp = 1_720_000_000;
  const signature = `sha256=${hmacSha256Hex(secret, `${timestamp}.${originalBody}`)}`;

  assert.equal(
    verifySepayHmac({
      rawBody: modifiedBody,
      signatureHeader: signature,
      timestampHeader: String(timestamp),
      secret,
      toleranceSeconds: 300,
      nowSeconds: timestamp
    }),
    false
  );
});

test("verifySepayHmac_whenTimestampExpired_thenReturnsFalse", () => {
  const rawBody = '{"id":92704}';
  const secret = "test-secret";
  const timestamp = 1_720_000_000;
  const signature = `sha256=${hmacSha256Hex(secret, `${timestamp}.${rawBody}`)}`;

  assert.equal(
    verifySepayHmac({
      rawBody,
      signatureHeader: signature,
      timestampHeader: String(timestamp),
      secret,
      toleranceSeconds: 300,
      nowSeconds: timestamp + 301
    }),
    false
  );
});

test("verifySepayHmac_whenTimestampTooFarFuture_thenReturnsFalse", () => {
  const rawBody = '{"id":92704}';
  const secret = "test-secret";
  const timestamp = 1_720_000_000;
  const signature = `sha256=${hmacSha256Hex(secret, `${timestamp}.${rawBody}`)}`;

  assert.equal(
    verifySepayHmac({
      rawBody,
      signatureHeader: signature,
      timestampHeader: String(timestamp),
      secret,
      toleranceSeconds: 300,
      nowSeconds: timestamp - 301
    }),
    false
  );
});

test("verifySepayHmac_whenMissingHeaders_thenReturnsFalse", () => {
  assert.equal(
    verifySepayHmac({
      rawBody: "{}",
      signatureHeader: null,
      timestampHeader: null,
      secret: "secret",
      toleranceSeconds: 300,
      nowSeconds: 1_720_000_000
    }),
    false
  );
});

test("parseApiKeyAuthorization_whenValidApiKey_thenReturnsKey", () => {
  assert.equal(parseApiKeyAuthorization("Apikey abc123"), "abc123");
});

test("parseApiKeyAuthorization_whenInvalidScheme_thenReturnsNull", () => {
  assert.equal(parseApiKeyAuthorization("Bearer abc123"), null);
});
