import { z } from "zod";
import { HttpError } from "../http/errors";

export interface SepayWebhookPayload {
  id: number;
  gateway: string;
  transactionDate: string;
  accountNumber: string;
  subAccount: string | null;
  code: string | null;
  content: string;
  transferType: string;
  description: string | null;
  transferAmount: number;
  accumulated: number | null;
  referenceCode: string | null;
}

const NullableString = z.union([z.string(), z.null()]).optional();
const NullableNumber = z.union([z.number().int(), z.null()]).optional();

const RawSepayPayloadSchema = z.object({
  id: z.number().int().positive(),
  gateway: z.string().min(1),
  transactionDate: z.string().min(1),
  accountNumber: z.string().min(1),
  subAccount: NullableString,
  code: NullableString,
  content: z.string(),
  transferType: z.string().min(1),
  description: NullableString,
  transferAmount: z.number().int().nonnegative(),
  accumulated: NullableNumber,
  referenceCode: NullableString
});

export function parseSepayPayload(rawBody: string): SepayWebhookPayload {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawBody);
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Invalid JSON body");
  }

  const result = RawSepayPayloadSchema.safeParse(parsedJson);
  if (!result.success) {
    throw new HttpError(400, "INVALID_SEPAY_PAYLOAD", "Invalid SePay payload");
  }

  const payload = result.data;
  return {
    id: payload.id,
    gateway: payload.gateway,
    transactionDate: payload.transactionDate,
    accountNumber: payload.accountNumber,
    subAccount: normalizeNullableString(payload.subAccount),
    code: normalizeNullableString(payload.code),
    content: payload.content,
    transferType: payload.transferType,
    description: normalizeNullableString(payload.description),
    transferAmount: payload.transferAmount,
    accumulated: payload.accumulated ?? null,
    referenceCode: normalizeNullableString(payload.referenceCode)
  };
}

export function normalizeNullableString(value: string | null | undefined): string | null {
  return value == null ? null : value;
}
