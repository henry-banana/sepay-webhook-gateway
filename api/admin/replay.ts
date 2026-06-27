import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createDelivery, findEventById } from "../../src/db/repositories";
import { forwardDeliveryById } from "../../src/forwarding/forwarder";
import { isHttpError, HttpError } from "../../src/http/errors";
import { sendError, sendJson } from "../../src/http/responses";
import { loadRoutes, selectRoute } from "../../src/routes/routes";
import { normalizeSepayEvent } from "../../src/sepay/normalize";
import { readRawBody } from "../../src/sepay/raw-body";
import { requireAdmin } from "../../src/security/admin";

interface ReplayRequest {
  eventId?: string;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST");
    return;
  }

  try {
    requireAdmin(req.headers);
    const body = await readJsonBody(req);
    if (!body.eventId) {
      throw new HttpError(400, "EVENT_ID_REQUIRED", "eventId is required");
    }

    const eventRecord = await findEventById(body.eventId);
    if (!eventRecord) {
      throw new HttpError(404, "EVENT_NOT_FOUND", "Webhook event not found");
    }

    const normalized = normalizeSepayEvent(
      eventRecord.rawPayload,
      new Date(eventRecord.receivedAt),
      eventRecord.paymentCode
    );
    const selection = selectRoute(normalized, loadRoutes());
    if (!selection.route) {
      throw new HttpError(422, "NO_ROUTE", "No route matches this event");
    }

    const delivery = await createDelivery(eventRecord.id, selection.route);
    const result = await forwardDeliveryById(delivery.id);
    sendJson(res, 200, { deliveryId: delivery.id, result });
  } catch (error) {
    if (isHttpError(error)) {
      sendError(res, error.statusCode, error.code, error.message);
      return;
    }
    console.error("admin_replay_error", {
      message: error instanceof Error ? error.message : "unknown"
    });
    sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
}

async function readJsonBody(req: VercelRequest): Promise<ReplayRequest> {
  if (typeof req.body === "object" && req.body !== null) {
    return req.body as ReplayRequest;
  }
  const raw = await readRawBody(req);
  if (raw.trim() === "") {
    return {};
  }
  return JSON.parse(raw) as ReplayRequest;
}
