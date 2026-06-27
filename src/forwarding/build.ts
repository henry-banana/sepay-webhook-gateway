import type { RouteConfig } from "../routes/routes";
import type { SepayNormalizedEvent } from "../sepay/normalize";
import { hmacSha256Hex } from "../security/hmac";

export interface ForwardRequest {
  url: string;
  body: string;
  headers: Record<string, string>;
  timeoutMs: number;
}

export function buildForwardRequest(
  route: RouteConfig,
  event: SepayNormalizedEvent,
  timestampSeconds = Math.floor(Date.now() / 1000)
): ForwardRequest {
  if (route.profile === "tickefy-payment-callback") {
    return buildTickefyCallbackRequest(route, event);
  }
  return buildNormalizedRequest(route, event, timestampSeconds);
}

function buildNormalizedRequest(
  route: RouteConfig,
  event: SepayNormalizedEvent,
  timestampSeconds: number
): ForwardRequest {
  const body = JSON.stringify({
    eventId: event.eventId,
    provider: event.provider,
    providerEventId: event.providerEventId,
    sepayTransactionId: event.sepayTransactionId,
    gateway: event.gateway,
    accountNumber: event.accountNumber,
    subAccount: event.subAccount,
    paymentCode: event.paymentCode,
    transferType: event.transferType,
    amount: event.amount,
    currency: event.currency,
    referenceCode: event.referenceCode,
    content: event.content,
    description: event.description,
    transactionDate: event.transactionDate,
    occurredAt: event.occurredAt,
    receivedAt: event.receivedAt,
    rawPayload: event.rawPayload
  });

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-Webhook-Gateway-Event-Id": event.eventId,
    "X-Webhook-Gateway-Timestamp": String(timestampSeconds)
  };

  if (route.signingSecret) {
    const signingData = `${event.eventId}.${timestampSeconds}.${body}`;
    headers["X-Webhook-Gateway-Signature"] =
      `sha256=${hmacSha256Hex(route.signingSecret, signingData)}`;
  }

  return {
    url: route.targetUrl,
    body,
    headers,
    timeoutMs: route.timeoutMs
  };
}

function buildTickefyCallbackRequest(
  route: RouteConfig,
  event: SepayNormalizedEvent
): ForwardRequest {
  if (!route.signingSecret) {
    throw new Error("Tickefy route requires signingSecret");
  }
  if (!event.paymentCode) {
    throw new Error("Tickefy route requires paymentCode");
  }

  const status = "SUCCESS";
  const gatewayTransactionId = String(event.sepayTransactionId);
  const signatureData = `${event.paymentCode}|${gatewayTransactionId}|${status}|${event.amount}`;
  const signature = hmacSha256Hex(route.signingSecret, signatureData);
  const body = JSON.stringify({
    gatewayOrderId: event.paymentCode,
    gatewayTransactionId,
    status,
    amount: event.amount,
    signature
  });

  return {
    url: route.targetUrl,
    body,
    headers: {
      "Content-Type": "application/json"
    },
    timeoutMs: route.timeoutMs
  };
}
