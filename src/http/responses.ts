import type { VercelResponse } from "@vercel/node";

export function sendJson(
  res: VercelResponse,
  statusCode: number,
  body: unknown
): void {
  res.status(statusCode).setHeader("Content-Type", "application/json");
  res.send(JSON.stringify(body));
}

export function sendAccepted(res: VercelResponse): void {
  sendJson(res, 200, { success: true });
}

export function sendError(
  res: VercelResponse,
  statusCode: number,
  code: string,
  message: string
): void {
  sendJson(res, statusCode, {
    success: false,
    error: { code, message }
  });
}
