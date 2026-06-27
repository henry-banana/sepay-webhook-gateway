import { createHmac, createHash, timingSafeEqual } from "node:crypto";

export function hmacSha256Hex(secret: string, data: string): string {
  return createHmac("sha256", secret).update(data, "utf8").digest("hex");
}

export function safeEqualString(expected: string, received: string): boolean {
  const expectedDigest = createHash("sha256").update(expected, "utf8").digest();
  const receivedDigest = createHash("sha256").update(received, "utf8").digest();
  return (
    timingSafeEqual(expectedDigest, receivedDigest) &&
    expected.length === received.length
  );
}

export interface HmacVerificationInput {
  rawBody: string;
  signatureHeader: string | null;
  timestampHeader: string | null;
  secret: string;
  toleranceSeconds: number;
  nowSeconds?: number;
}

export function verifySepayHmac(input: HmacVerificationInput): boolean {
  if (!input.signatureHeader || !input.timestampHeader || !input.secret) {
    return false;
  }

  const timestamp = Number(input.timestampHeader);
  if (!Number.isInteger(timestamp) || timestamp <= 0) {
    return false;
  }

  const nowSeconds = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > input.toleranceSeconds) {
    return false;
  }

  const received = normalizeSha256Signature(input.signatureHeader);
  if (!received || !/^[a-f0-9]{64}$/.test(received)) {
    return false;
  }

  const signedPayload = `${input.timestampHeader}.${input.rawBody}`;
  const expected = hmacSha256Hex(input.secret, signedPayload);
  return safeEqualString(expected, received);
}

export function normalizeSha256Signature(header: string): string | null {
  const value = header.trim().toLowerCase();
  if (value.startsWith("sha256=")) {
    return value.slice("sha256=".length);
  }
  return value;
}
