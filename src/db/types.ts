import type { RouteProfile } from "../routes/routes";
import type { SepayNormalizedEvent } from "../sepay/normalize";
import type { SepayWebhookPayload } from "../sepay/payload";

export type WebhookEventStatus =
  | "RECEIVED"
  | "DISPATCH_PENDING"
  | "DISPATCHED"
  | "FAILED"
  | "DEAD_LETTER"
  | "IGNORED_MONEY_OUT"
  | "IGNORED_NO_CODE"
  | "IGNORED_NO_ROUTE";

export type DeliveryStatus = "PENDING" | "DELIVERED" | "FAILED" | "DEAD_LETTER";

export interface WebhookEventRecord {
  id: string;
  provider: "SEPAY";
  providerEventId: string;
  sepayTransactionId: number;
  gateway: string;
  transactionDate: string;
  occurredAt: string | null;
  accountNumber: string;
  subAccount: string | null;
  paymentCode: string | null;
  content: string;
  transferType: string;
  amount: number;
  accumulated: number | null;
  referenceCode: string | null;
  rawPayload: SepayWebhookPayload;
  authMode: string;
  status: WebhookEventStatus;
  receivedAt: string;
  processedAt: string | null;
  errorMessage: string | null;
}

export interface WebhookDeliveryRecord {
  id: string;
  webhookEventId: string;
  routeName: string;
  targetUrl: string;
  profile: RouteProfile;
  attemptCount: number;
  status: DeliveryStatus;
  httpStatus: number | null;
  responseBody: string | null;
  errorMessage: string | null;
  nextRetryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface InsertWebhookEventInput {
  event: SepayNormalizedEvent;
  authMode: string;
  status: WebhookEventStatus;
}
