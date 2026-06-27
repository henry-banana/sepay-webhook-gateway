import { query } from "./pool";
import type {
  DeliveryStatus,
  InsertWebhookEventInput,
  WebhookDeliveryRecord,
  WebhookEventRecord,
  WebhookEventStatus
} from "./types";
import type { RouteConfig } from "../routes/routes";

interface WebhookEventRow {
  id: string;
  provider: "SEPAY";
  provider_event_id: string;
  sepay_transaction_id: string;
  gateway: string;
  transaction_date: string;
  occurred_at: Date | null;
  account_number: string;
  sub_account: string | null;
  payment_code: string | null;
  content: string;
  transfer_type: string;
  amount: string;
  accumulated: string | null;
  reference_code: string | null;
  raw_payload: unknown;
  auth_mode: string;
  status: WebhookEventStatus;
  received_at: Date;
  processed_at: Date | null;
  error_message: string | null;
}

interface WebhookDeliveryRow {
  id: string;
  webhook_event_id: string;
  route_name: string;
  target_url: string;
  profile: "normalized" | "tickefy-payment-callback";
  attempt_count: number;
  status: DeliveryStatus;
  http_status: number | null;
  response_body: string | null;
  error_message: string | null;
  next_retry_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export async function insertWebhookEvent(
  input: InsertWebhookEventInput
): Promise<{ event: WebhookEventRecord; inserted: boolean }> {
  const event = input.event;
  const result = await query<WebhookEventRow>(
    `
      INSERT INTO webhook_events (
        provider, provider_event_id, sepay_transaction_id, gateway,
        transaction_date, occurred_at, account_number, sub_account,
        payment_code, content, transfer_type, amount, accumulated,
        reference_code, raw_payload, auth_mode, status
      )
      VALUES (
        'SEPAY', $1, $2, $3,
        $4, $5, $6, $7,
        $8, $9, $10, $11, $12,
        $13, $14::jsonb, $15, $16
      )
      ON CONFLICT DO NOTHING
      RETURNING *
    `,
    [
      event.providerEventId,
      event.sepayTransactionId,
      event.gateway,
      event.transactionDate,
      event.occurredAt,
      event.accountNumber,
      event.subAccount,
      event.paymentCode,
      event.content,
      event.transferType,
      event.amount,
      event.rawPayload.accumulated,
      event.referenceCode,
      JSON.stringify(event.rawPayload),
      input.authMode,
      input.status
    ]
  );

  if (result.rowCount && result.rowCount > 0) {
    return { event: mapEventRow(result.rows[0]!), inserted: true };
  }

  const existing = await findEventBySepayTransactionId(event.sepayTransactionId);
  if (!existing) {
    throw new Error("Event insert conflicted but existing row was not found");
  }
  return { event: existing, inserted: false };
}

export async function findEventBySepayTransactionId(
  sepayTransactionId: number
): Promise<WebhookEventRecord | null> {
  const result = await query<WebhookEventRow>(
    "SELECT * FROM webhook_events WHERE sepay_transaction_id = $1",
    [sepayTransactionId]
  );
  return result.rows[0] ? mapEventRow(result.rows[0]) : null;
}

export async function findEventById(id: string): Promise<WebhookEventRecord | null> {
  const result = await query<WebhookEventRow>("SELECT * FROM webhook_events WHERE id = $1", [id]);
  return result.rows[0] ? mapEventRow(result.rows[0]) : null;
}

export async function listEvents(options: {
  status?: string | null;
  limit: number;
}): Promise<WebhookEventRecord[]> {
  const limit = Math.min(Math.max(options.limit, 1), 100);
  const result = options.status
    ? await query<WebhookEventRow>(
        "SELECT * FROM webhook_events WHERE status = $1 ORDER BY received_at DESC LIMIT $2",
        [options.status, limit]
      )
    : await query<WebhookEventRow>(
        "SELECT * FROM webhook_events ORDER BY received_at DESC LIMIT $1",
        [limit]
      );
  return result.rows.map(mapEventRow);
}

export async function updateEventStatus(
  id: string,
  status: WebhookEventStatus,
  errorMessage: string | null = null
): Promise<void> {
  const processedStatuses: WebhookEventStatus[] = [
    "DISPATCHED",
    "DEAD_LETTER",
    "IGNORED_MONEY_OUT",
    "IGNORED_NO_CODE",
    "IGNORED_NO_ROUTE"
  ];
  await query(
    `
      UPDATE webhook_events
      SET status = $2,
          error_message = $3,
          processed_at = CASE WHEN $4 THEN NOW() ELSE processed_at END
      WHERE id = $1
    `,
    [id, status, errorMessage, processedStatuses.includes(status)]
  );
}

export async function createDelivery(
  eventId: string,
  route: RouteConfig,
  status: DeliveryStatus = "PENDING"
): Promise<WebhookDeliveryRecord> {
  const result = await query<WebhookDeliveryRow>(
    `
      INSERT INTO webhook_deliveries (
        webhook_event_id, route_name, target_url, profile, status, next_retry_at
      )
      VALUES ($1, $2, $3, $4, $5, NOW())
      RETURNING *
    `,
    [eventId, route.name, route.targetUrl, route.profile, status]
  );
  return mapDeliveryRow(result.rows[0]!);
}

export async function findDeliveryById(id: string): Promise<WebhookDeliveryRecord | null> {
  const result = await query<WebhookDeliveryRow>(
    "SELECT * FROM webhook_deliveries WHERE id = $1",
    [id]
  );
  return result.rows[0] ? mapDeliveryRow(result.rows[0]) : null;
}

export async function getDueDeliveries(limit: number): Promise<WebhookDeliveryRecord[]> {
  const result = await query<WebhookDeliveryRow>(
    `
      SELECT *
      FROM webhook_deliveries
      WHERE status IN ('PENDING', 'FAILED')
        AND (next_retry_at IS NULL OR next_retry_at <= NOW())
      ORDER BY created_at ASC
      LIMIT $1
    `,
    [Math.min(Math.max(limit, 1), 50)]
  );
  return result.rows.map(mapDeliveryRow);
}

export async function markDeliveryDelivered(
  deliveryId: string,
  attemptCount: number,
  httpStatus: number,
  responseBody: string | null
): Promise<void> {
  await query(
    `
      UPDATE webhook_deliveries
      SET attempt_count = $2,
          status = 'DELIVERED',
          http_status = $3,
          response_body = $4,
          error_message = NULL,
          next_retry_at = NULL,
          updated_at = NOW()
      WHERE id = $1
    `,
    [deliveryId, attemptCount, httpStatus, responseBody]
  );
}

export async function markDeliveryFailed(
  deliveryId: string,
  attemptCount: number,
  status: DeliveryStatus,
  httpStatus: number | null,
  responseBody: string | null,
  errorMessage: string,
  nextRetryAt: Date | null
): Promise<void> {
  await query(
    `
      UPDATE webhook_deliveries
      SET attempt_count = $2,
          status = $3,
          http_status = $4,
          response_body = $5,
          error_message = $6,
          next_retry_at = $7,
          updated_at = NOW()
      WHERE id = $1
    `,
    [deliveryId, attemptCount, status, httpStatus, responseBody, errorMessage, nextRetryAt]
  );
}

export function mapEventRow(row: WebhookEventRow): WebhookEventRecord {
  return {
    id: row.id,
    provider: row.provider,
    providerEventId: row.provider_event_id,
    sepayTransactionId: Number(row.sepay_transaction_id),
    gateway: row.gateway,
    transactionDate: row.transaction_date,
    occurredAt: row.occurred_at?.toISOString() ?? null,
    accountNumber: row.account_number,
    subAccount: row.sub_account,
    paymentCode: row.payment_code,
    content: row.content,
    transferType: row.transfer_type,
    amount: Number(row.amount),
    accumulated: row.accumulated == null ? null : Number(row.accumulated),
    referenceCode: row.reference_code,
    rawPayload: row.raw_payload as WebhookEventRecord["rawPayload"],
    authMode: row.auth_mode,
    status: row.status,
    receivedAt: row.received_at.toISOString(),
    processedAt: row.processed_at?.toISOString() ?? null,
    errorMessage: row.error_message
  };
}

export function mapDeliveryRow(row: WebhookDeliveryRow): WebhookDeliveryRecord {
  return {
    id: row.id,
    webhookEventId: row.webhook_event_id,
    routeName: row.route_name,
    targetUrl: row.target_url,
    profile: row.profile,
    attemptCount: row.attempt_count,
    status: row.status,
    httpStatus: row.http_status,
    responseBody: row.response_body,
    errorMessage: row.error_message,
    nextRetryAt: row.next_retry_at?.toISOString() ?? null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString()
  };
}
