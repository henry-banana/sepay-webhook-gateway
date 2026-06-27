import type { VercelRequest, VercelResponse } from "@vercel/node";
import { waitUntil } from "@vercel/functions";
import { forwardDeliveryById } from "../../src/forwarding/forwarder";
import { isHttpError } from "../../src/http/errors";
import { sendAccepted, sendError } from "../../src/http/responses";
import { readRawBody } from "../../src/sepay/raw-body";
import { receiveSepayWebhook } from "../../src/sepay/receive";

export const config = {
  api: {
    bodyParser: false
  }
};

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method !== "POST") {
    sendError(res, 405, "METHOD_NOT_ALLOWED", "Use POST");
    return;
  }

  try {
    const rawBody = await readRawBody(req);
    const result = await receiveSepayWebhook(rawBody, req.headers);
    if (result.deliveryId) {
      waitUntil(forwardDeliveryById(result.deliveryId).catch((error) => {
        console.error("background_forward_failed", {
          deliveryId: result.deliveryId,
          message: error instanceof Error ? error.message : "unknown"
        });
      }));
    }
    sendAccepted(res);
  } catch (error) {
    if (isHttpError(error)) {
      sendError(res, error.statusCode, error.code, error.message);
      return;
    }
    console.error("sepay_webhook_unhandled_error", {
      message: error instanceof Error ? error.message : "unknown"
    });
    sendError(res, 500, "INTERNAL_ERROR", "Internal server error");
  }
}
