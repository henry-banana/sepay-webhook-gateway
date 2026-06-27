export function assertSafeTargetUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol === "https:") {
    return url;
  }

  const isLocalhost =
    url.protocol === "http:" &&
    ["localhost", "127.0.0.1", "::1"].includes(url.hostname);

  if (isLocalhost && process.env.NODE_ENV !== "production") {
    return url;
  }

  throw new Error("Target URL must use HTTPS in production");
}
