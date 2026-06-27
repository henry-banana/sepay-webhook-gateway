import { z } from "zod";
import type { SepayNormalizedEvent } from "../sepay/normalize";

export type RouteProfile = "normalized" | "tickefy-payment-callback";

export interface RouteConfig {
  name: string;
  paymentCodePrefix: string;
  targetUrl: string;
  profile: RouteProfile;
  signingSecret: string | null;
  timeoutMs: number;
  maxAttempts: number;
  allowMoneyOut: boolean;
  allowContentFallback: boolean;
}

export interface RouteSelection {
  route: RouteConfig | null;
  paymentCode: string | null;
}

const RouteSchema = z.object({
  name: z.string().min(1),
  paymentCodePrefix: z.string().min(1),
  targetUrl: z.string().url(),
  profile: z.enum(["normalized", "tickefy-payment-callback"]).default("normalized"),
  signingSecret: z.string().optional(),
  signingSecretEnv: z.string().optional(),
  timeoutMs: z.number().int().positive().default(5000),
  maxAttempts: z.number().int().positive().default(4),
  allowMoneyOut: z.boolean().default(false),
  allowContentFallback: z.boolean().default(false)
});

export function loadRoutes(env: NodeJS.ProcessEnv = process.env): RouteConfig[] {
  const routesJson = env.ROUTES_JSON?.trim();
  if (routesJson) {
    const parsed = z.array(RouteSchema).parse(JSON.parse(routesJson));
    return parsed.map((route) => ({
      name: route.name,
      paymentCodePrefix: route.paymentCodePrefix,
      targetUrl: route.targetUrl,
      profile: route.profile,
      signingSecret: resolveSecret(route.signingSecret, route.signingSecretEnv, env),
      timeoutMs: route.timeoutMs,
      maxAttempts: route.maxAttempts,
      allowMoneyOut: route.allowMoneyOut,
      allowContentFallback: route.allowContentFallback
    }));
  }

  const tickefyUrl = env.TICKEFY_PAYMENT_WEBHOOK_URL?.trim();
  if (!tickefyUrl) {
    return [];
  }

  return [
    {
      name: "tickefy-payment",
      paymentCodePrefix: env.TICKEFY_PAYMENT_CODE_PREFIX?.trim() || "TKF",
      targetUrl: tickefyUrl,
      profile: "tickefy-payment-callback",
      signingSecret: env.TICKEFY_PAYMENT_CALLBACK_SECRET?.trim() || null,
      timeoutMs: 5000,
      maxAttempts: 4,
      allowMoneyOut: false,
      allowContentFallback: false
    }
  ];
}

export function selectRoute(
  event: Pick<SepayNormalizedEvent, "paymentCode" | "content">,
  routes: RouteConfig[]
): RouteSelection {
  const directCode = normalizeCode(event.paymentCode);
  if (directCode) {
    const directRoute = routes.find((route) => directCode.startsWith(route.paymentCodePrefix));
    return { route: directRoute ?? null, paymentCode: directCode };
  }

  for (const route of routes) {
    if (!route.allowContentFallback) {
      continue;
    }
    const fallback = extractPaymentCodeFromContent(event.content, route.paymentCodePrefix);
    if (fallback) {
      return { route, paymentCode: fallback };
    }
  }

  return { route: null, paymentCode: null };
}

export function findRouteByName(name: string, routes: RouteConfig[]): RouteConfig | null {
  return routes.find((route) => route.name === name) ?? null;
}

function resolveSecret(
  literal: string | undefined,
  envName: string | undefined,
  env: NodeJS.ProcessEnv
): string | null {
  if (literal && literal.trim() !== "") {
    return literal;
  }
  if (envName && env[envName]?.trim()) {
    return env[envName]!.trim();
  }
  return null;
}

function normalizeCode(code: string | null): string | null {
  if (code == null || code.trim() === "") {
    return null;
  }
  return code.trim();
}

function extractPaymentCodeFromContent(content: string, prefix: string): string | null {
  const escapedPrefix = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = new RegExp(`\\b(${escapedPrefix}[A-Za-z0-9_-]+)\\b`).exec(content);
  return match?.[1] ?? null;
}
