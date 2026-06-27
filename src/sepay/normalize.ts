import type { SepayWebhookPayload } from "./payload";

export interface SepayNormalizedEvent {
  eventId: string;
  provider: "SEPAY";
  providerEventId: string;
  sepayTransactionId: number;
  gateway: string;
  accountNumber: string;
  subAccount: string | null;
  paymentCode: string | null;
  transferType: string;
  amount: number;
  currency: "VND";
  referenceCode: string | null;
  content: string;
  description: string | null;
  transactionDate: string;
  occurredAt: string | null;
  receivedAt: string;
  rawPayload: SepayWebhookPayload;
}

export function normalizeSepayEvent(
  payload: SepayWebhookPayload,
  receivedAt: Date,
  paymentCodeOverride?: string | null
): SepayNormalizedEvent {
  const paymentCode = normalizePaymentCode(paymentCodeOverride ?? payload.code);
  const providerEventId = `sepay_${payload.id}`;

  return {
    eventId: providerEventId,
    provider: "SEPAY",
    providerEventId,
    sepayTransactionId: payload.id,
    gateway: payload.gateway,
    accountNumber: payload.accountNumber,
    subAccount: payload.subAccount,
    paymentCode,
    transferType: payload.transferType,
    amount: payload.transferAmount,
    currency: "VND",
    referenceCode: payload.referenceCode,
    content: payload.content,
    description: payload.description,
    transactionDate: payload.transactionDate,
    occurredAt: parseSepayTransactionDate(payload.transactionDate),
    receivedAt: receivedAt.toISOString(),
    rawPayload: payload
  };
}

export function normalizePaymentCode(code: string | null): string | null {
  if (code == null || code.trim() === "") {
    return null;
  }
  return code.trim();
}

export function isMoneyIn(payload: Pick<SepayWebhookPayload, "transferType">): boolean {
  return payload.transferType.toLowerCase() === "in";
}

export function parseSepayTransactionDate(value: string): string | null {
  const trimmed = value.trim();
  if (trimmed === "") {
    return null;
  }

  const isoLike = Date.parse(trimmed);
  if (!Number.isNaN(isoLike)) {
    return new Date(isoLike).toISOString();
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    return null;
  }

  const [, year, month, day, hour, minute, second] = match;
  const vietnamTime = `${year}-${month}-${day}T${hour}:${minute}:${second}+07:00`;
  const timestamp = Date.parse(vietnamTime);
  return Number.isNaN(timestamp) ? null : new Date(timestamp).toISOString();
}
