import type { VercelRequest, VercelResponse } from "@vercel/node";
import { sendJson } from "../src/http/responses";

export default function handler(_req: VercelRequest, res: VercelResponse): void {
  sendJson(res, 200, {
    status: "ok",
    service: "sepay-webhook-gateway"
  });
}
