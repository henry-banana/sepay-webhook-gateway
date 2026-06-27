import type { VercelRequest, VercelResponse } from "@vercel/node";
import { listEvents } from "../../src/db/repositories";
import { isHttpError } from "../../src/http/errors";
import { sendError, sendJson } from "../../src/http/responses";
import { requireAdmin } from "../../src/security/admin";

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "GET") {
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use GET");
    return;
  }

  try {
    requireAdmin(req.headers);
    const limit = Number(req.query.limit ?? 50);
    const status = typeof req.query.status === "string" ? req.query.status : null;
    const events = await listEvents({ status, limit: Number.isFinite(limit) ? limit : 50 });
    sendJson(res, 200, { data: events });
  } catch (error) {
    if (isHttpError(error)) {
      sendError(res, error.statusCode, error.code, error.message);
      return;
    }
    console.error("admin_events_error", {
      message: error instanceof Error ? error.message : "unknown"
    });
    sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
}
