import { getGatewayConfig } from "../config/env";
import { HttpError } from "../http/errors";
import { getHeader, type HeaderMap } from "./auth";
import { safeEqualString } from "./hmac";

export function requireAdmin(headers: HeaderMap): void {
  const token = getGatewayConfig().adminToken;
  verifyToken(headers, token, "ADMIN_TOKEN", "UNAUTHORIZED_ADMIN");
}

export function requireCron(headers: HeaderMap): void {
  const token = getGatewayConfig().cronSecret;
  verifyToken(headers, token, "CRON_SECRET", "UNAUTHORIZED_CRON");
}

function verifyToken(
  headers: HeaderMap,
  expected: string | null,
  envName: string,
  errorCode: string
): void {
  if (!expected) {
    throw new HttpError(500, `${envName}_MISSING`, `${envName} is not configured`);
  }
  const received =
    parseBearer(getHeader(headers, "authorization")) ??
    getHeader(headers, "x-admin-token") ??
    getHeader(headers, "x-cron-secret");
  if (!received || !safeEqualString(expected, received)) {
    throw new HttpError(401, errorCode, "Unauthorized");
  }
}

function parseBearer(header: string | null): string | null {
  if (!header) {
    return null;
  }
  const [scheme, ...rest] = header.trim().split(/\s+/);
  if (!scheme || scheme.toLowerCase() !== "bearer") {
    return null;
  }
  const token = rest.join(" ").trim();
  return token.length > 0 ? token : null;
}
