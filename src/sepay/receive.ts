import { createDelivery, insertWebhookEvent, updateEventStatus } from "../db/repositories";
import type { WebhookEventStatus } from "../db/types";
import { HttpError } from "../http/errors";
import { loadRoutes, selectRoute } from "../routes/routes";
import { verifyInboundSepayAuth, type HeaderMap } from "../security/auth";
import { isMoneyIn, normalizeSepayEvent } from "./normalize";
import { parseSepayPayload } from "./payload";

export interface ReceiveWebhookResult {
  accepted: true;
  duplicate: boolean;
  eventId: string;
  deliveryId: string | null;
  status: WebhookEventStatus;
}

export async function receiveSepayWebhook(
  rawBody: string,
  headers: HeaderMap,
  options: { now?: Date; nowSeconds?: number } = {}
): Promise<ReceiveWebhookResult> {
  if (rawBody.trim() === "") {
    throw new HttpError(400, "EMPTY_BODY", "Request body is empty");
  }

  const authMode = verifyInboundSepayAuth(rawBody, headers, options.nowSeconds);
  const payload = parseSepayPayload(rawBody);
  const receivedAt = options.now ?? new Date();
  const initialEvent = normalizeSepayEvent(payload, receivedAt);
  const routes = loadRoutes();
  const selection = selectRoute(initialEvent, routes);
  const event = normalizeSepayEvent(payload, receivedAt, selection.paymentCode);
  const status = classifyInitialStatus(payload, selection.route !== null, event.paymentCode);

  const inserted = await insertWebhookEvent({
    event,
    authMode,
    status
  });

  if (!inserted.inserted) {
    return {
      accepted: true,
      duplicate: true,
      eventId: inserted.event.id,
      deliveryId: null,
      status: inserted.event.status
    };
  }

  if (!selection.route || status !== "RECEIVED") {
    await updateEventStatus(inserted.event.id, status);
    return {
      accepted: true,
      duplicate: false,
      eventId: inserted.event.id,
      deliveryId: null,
      status
    };
  }

  const delivery = await createDelivery(inserted.event.id, selection.route);
  await updateEventStatus(inserted.event.id, "DISPATCH_PENDING");

  return {
    accepted: true,
    duplicate: false,
    eventId: inserted.event.id,
    deliveryId: delivery.id,
    status: "DISPATCH_PENDING"
  };
}

function classifyInitialStatus(
  payload: { transferType: string },
  hasRoute: boolean,
  paymentCode: string | null
): WebhookEventStatus {
  if (!isMoneyIn(payload)) {
    return "IGNORED_MONEY_OUT";
  }
  if (!paymentCode) {
    return "IGNORED_NO_CODE";
  }
  if (!hasRoute) {
    return "IGNORED_NO_ROUTE";
  }
  return "RECEIVED";
}
