import {
  findDeliveryById,
  findEventById,
  markDeliveryDelivered,
  markDeliveryFailed,
  updateEventStatus
} from "../db/repositories";
import type { WebhookDeliveryRecord, WebhookEventRecord } from "../db/types";
import { findRouteByName, loadRoutes, type RouteConfig } from "../routes/routes";
import { normalizeSepayEvent } from "../sepay/normalize";
import { assertSafeTargetUrl } from "../security/url";
import { buildForwardRequest } from "./build";

const RETRY_DELAYS_SECONDS = [60, 300, 900];

export interface ForwardResult {
  deliveryId: string;
  status: "DELIVERED" | "FAILED" | "DEAD_LETTER";
  httpStatus: number | null;
}

export async function forwardDeliveryById(deliveryId: string): Promise<ForwardResult> {
  const delivery = await findDeliveryById(deliveryId);
  if (!delivery) {
    throw new Error(`Delivery not found: ${deliveryId}`);
  }
  const event = await findEventById(delivery.webhookEventId);
  if (!event) {
    throw new Error(`Webhook event not found: ${delivery.webhookEventId}`);
  }

  const route = findRouteByName(delivery.routeName, loadRoutes());
  if (!route) {
    await failDelivery(delivery, event, null, null, "Route config not found", true);
    return { deliveryId, status: "DEAD_LETTER", httpStatus: null };
  }

  return forwardDelivery(delivery, event, route);
}

export async function forwardDelivery(
  delivery: WebhookDeliveryRecord,
  eventRecord: WebhookEventRecord,
  route: RouteConfig
): Promise<ForwardResult> {
  const attemptCount = delivery.attemptCount + 1;
  const event = normalizeSepayEvent(
    eventRecord.rawPayload,
    new Date(eventRecord.receivedAt),
    eventRecord.paymentCode
  );

  try {
    assertSafeTargetUrl(route.targetUrl);
    const request = buildForwardRequest(route, event);
    const response = await fetch(request.url, {
      method: "POST",
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(request.timeoutMs),
      redirect: "error"
    });
    const responseBody = await response.text();
    const bodyExcerpt = excerpt(responseBody);

    if (response.ok) {
      await markDeliveryDelivered(delivery.id, attemptCount, response.status, bodyExcerpt);
      await updateEventStatus(eventRecord.id, "DISPATCHED");
      return { deliveryId: delivery.id, status: "DELIVERED", httpStatus: response.status };
    }

    const terminal = attemptCount >= route.maxAttempts;
    await failDelivery(
      delivery,
      eventRecord,
      response.status,
      bodyExcerpt,
      `Downstream returned HTTP ${response.status}`,
      terminal,
      attemptCount,
      route
    );
    return {
      deliveryId: delivery.id,
      status: terminal ? "DEAD_LETTER" : "FAILED",
      httpStatus: response.status
    };
  } catch (error) {
    const terminal = attemptCount >= route.maxAttempts;
    await failDelivery(
      delivery,
      eventRecord,
      null,
      null,
      error instanceof Error ? error.message : "Unknown forwarding error",
      terminal,
      attemptCount,
      route
    );
    return { deliveryId: delivery.id, status: terminal ? "DEAD_LETTER" : "FAILED", httpStatus: null };
  }
}

async function failDelivery(
  delivery: WebhookDeliveryRecord,
  event: WebhookEventRecord,
  httpStatus: number | null,
  responseBody: string | null,
  errorMessage: string,
  terminal: boolean,
  attemptCount = delivery.attemptCount + 1,
  route?: RouteConfig
): Promise<void> {
  const nextRetryAt = terminal ? null : computeNextRetry(attemptCount);
  const status = terminal ? "DEAD_LETTER" : "FAILED";
  await markDeliveryFailed(
    delivery.id,
    attemptCount,
    status,
    httpStatus,
    responseBody,
    errorMessage,
    nextRetryAt
  );
  await updateEventStatus(
    event.id,
    terminal ? "DEAD_LETTER" : "FAILED",
    route ? null : errorMessage
  );
}

function computeNextRetry(attemptCount: number): Date {
  const delay = RETRY_DELAYS_SECONDS[Math.min(attemptCount - 1, RETRY_DELAYS_SECONDS.length - 1)]!;
  return new Date(Date.now() + delay * 1000);
}

function excerpt(body: string): string | null {
  const trimmed = body.trim();
  if (trimmed === "") {
    return null;
  }
  return trimmed.slice(0, 2000);
}
