import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getDueDeliveries } from "../../src/db/repositories";
import { forwardDeliveryById } from "../../src/forwarding/forwarder";
import { isHttpError } from "../../src/http/errors";
import { sendError, sendJson } from "../../src/http/responses";
import { requireCron } from "../../src/security/admin";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "GET" && req.method !== "POST") {
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET or POST");
    return;
  }

  try {
    requireCron(req.headers);
    const limit = Number(req.query.limit ?? 10);
    const deliveries = await getDueDeliveries(Number.isFinite(limit) ? limit : 10);
    const results = [];
    for (const delivery of deliveries) {
      results.push(await forwardDeliveryById(delivery.id));
    }
    sendJson(res, 200, { processed: results.length, results });
  } catch (error) {
    if (isHttpError(error)) {
      sendError(res, error.statusCode, error.code, error.message);
      return;
    }
    console.error("cron_retry_error", {
      message: error instanceof Error ? error.message : "unknown"
    });
    sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
}
