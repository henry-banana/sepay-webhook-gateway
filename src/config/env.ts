import { z } from "zod";

export type SepayAuthMode = "HMAC_SHA256" | "API_KEY" | "NONE";

export interface GatewayConfig {
  authMode: SepayAuthMode;
  sepayWebhookSecret: string | null;
  sepayApiKey: string | null;
  timestampToleranceSeconds: number;
  databaseUrl: string | null;
  databaseSsl: boolean;
  adminToken: string | null;
  cronSecret: string | null;
}

const EnvSchema = z.object({
  SEPAY_AUTH_MODE: z
    .enum(["HMAC_SHA256", "API_KEY", "NONE"])
    .default("HMAC_SHA256"),
  SEPAY_WEBHOOK_SECRET: z.string().optional(),
  SEPAY_API_KEY: z.string().optional(),
  SEPAY_TIMESTAMP_TOLERANCE_SECONDS: z.coerce.number().int().positive().default(300),
  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: z
    .enum(["true", "false"])
    .optional()
    .transform((value) => value === "true"),
  ADMIN_TOKEN: z.string().optional(),
  CRON_SECRET: z.string().optional()
});

export function getGatewayConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const parsed = EnvSchema.parse(env);

  return {
    authMode: parsed.SEPAY_AUTH_MODE,
    sepayWebhookSecret: blankToNull(parsed.SEPAY_WEBHOOK_SECRET),
    sepayApiKey: blankToNull(parsed.SEPAY_API_KEY),
    timestampToleranceSeconds: parsed.SEPAY_TIMESTAMP_TOLERANCE_SECONDS,
    databaseUrl: blankToNull(parsed.DATABASE_URL),
    databaseSsl: parsed.DATABASE_SSL ?? false,
    adminToken: blankToNull(parsed.ADMIN_TOKEN),
    cronSecret: blankToNull(parsed.CRON_SECRET)
  };
}

export function requireEnvValue(name: string, value: string | null): string {
  if (!value) {
    throw new Error(`${name} is required`);
  }
  return value;
}

function blankToNull(value: string | undefined): string | null {
  if (value == null || value.trim() === "") {
    return null;
  }
  return value;
}
