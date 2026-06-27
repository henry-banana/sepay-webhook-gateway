import type { IncomingMessage } from "node:http";

export async function readRawBody(req: IncomingMessage & { body?: unknown }): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }

  if (chunks.length > 0) {
    return Buffer.concat(chunks).toString("utf8");
  }

  if (typeof req.body === "string") {
    return req.body;
  }
  if (Buffer.isBuffer(req.body)) {
    return req.body.toString("utf8");
  }

  return "";
}
