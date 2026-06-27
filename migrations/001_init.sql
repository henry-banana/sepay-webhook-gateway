CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS webhook_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL DEFAULT 'SEPAY',
    provider_event_id TEXT NOT NULL,
    sepay_transaction_id BIGINT NOT NULL,
    gateway TEXT,
    transaction_date TEXT,
    occurred_at TIMESTAMPTZ,
    account_number TEXT,
    sub_account TEXT,
    payment_code TEXT,
    content TEXT,
    transfer_type TEXT,
    amount BIGINT,
    accumulated BIGINT,
    reference_code TEXT,
    raw_payload JSONB NOT NULL,
    auth_mode TEXT NOT NULL,
    status TEXT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    processed_at TIMESTAMPTZ,
    error_message TEXT,
    CONSTRAINT uq_webhook_provider_event UNIQUE (provider, provider_event_id),
    CONSTRAINT uq_webhook_sepay_transaction UNIQUE (sepay_transaction_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_status_received
    ON webhook_events(status, received_at DESC);

CREATE INDEX IF NOT EXISTS idx_webhook_events_payment_code
    ON webhook_events(payment_code);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    webhook_event_id UUID NOT NULL REFERENCES webhook_events(id) ON DELETE CASCADE,
    route_name TEXT NOT NULL,
    target_url TEXT NOT NULL,
    profile TEXT NOT NULL,
    attempt_count INT NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    http_status INT,
    response_body TEXT,
    error_message TEXT,
    next_retry_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_retry
    ON webhook_deliveries(status, next_retry_at)
    WHERE status IN ('PENDING', 'FAILED');
