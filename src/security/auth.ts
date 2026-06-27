import { getGatewayConfig, requireEnvValue } from "../config/env";
import { HttpError } from "../http/errors";
import { safeEqualString, verifySepayHmac } from "./hmac";

export type HeaderMap = Record<string, string | string[] | undefined>;

export function getHeader(headers: HeaderMap, name: string): string | null {
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }
  return value ?? null;
}

export function verifyInboundSepayAuth(
  rawBody: string,
  headers: HeaderMap,
  nowSeconds?: number
): string {
  const config = getGatewayConfig();

  switch (config.authMode) {
    case "HMAC_SHA256": {
      const secret = requireEnvValue("SEPAY_WEBHOOK_SECRET", config.sepayWebhookSecret);
      const verificationInput = {
        rawBody,
        signatureHeader: getHeader(headers, "x-sepay-signature"),
        timestampHeader: getHeader(headers, "x-sepay-timestamp"),
        secret,
        toleranceSeconds: config.timestampToleranceSeconds
      };
      const ok = verifySepayHmac(
        nowSeconds === undefined
          ? verificationInput
          : { ...verificationInput, nowSeconds }
      );
      if (!ok) {
        throw new HttpError(401, "INVALID_SEPAY_SIGNATURE", "Invalid SePay signature");
      }
      return "HMAC_SHA256";
    }
    case "API_KEY": {
      const expected = requireEnvValue("SEPAY_API_KEY", config.sepayApiKey);
      const received = parseApiKeyAuthorization(getHeader(headers, "authorization"));
      if (!received || !safeEqualString(expected, received)) {
        throw new HttpError(401, "INVALID_SEPAY_API_KEY", "Invalid SePay API key");
      }
      return "API_KEY";
    }
    case "NONE":
      if (process.env.NODE_ENV === "production") {
        throw new HttpError(500, "UNSAFE_AUTH_MODE", "SEPAY_AUTH_MODE=NONE is not allowed in production");
      }
      return "NONE";
  }
}

export function parseApiKeyAuthorization(header: string | null): string | null {
  if (!header) {
    return null;
  }
  const [scheme, ...rest] = header.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== "apikey") {
    return null;
  }
  const value = rest.join(" ").trim();
  return value.length > 0 ? value : null;
}
