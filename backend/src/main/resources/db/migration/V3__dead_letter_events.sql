CREATE TABLE dead_letter_events (
    event_id UUID PRIMARY KEY,
    event_type VARCHAR(80) NOT NULL,
    aggregate_id UUID NOT NULL,
    correlation_id VARCHAR(120) NOT NULL,
    occurred_at TIMESTAMP WITH TIME ZONE NOT NULL,
    schema_version INTEGER NOT NULL,
    user_id UUID NOT NULL,
    payload TEXT NOT NULL,
    dlt_topic VARCHAR(200) NOT NULL,
    dlt_partition INTEGER NOT NULL,
    dlt_offset BIGINT NOT NULL,
    error_message VARCHAR(1000),
    status VARCHAR(20) NOT NULL CHECK (status IN ('RECEIVED', 'RETRIED')),
    retry_count INTEGER NOT NULL DEFAULT 0,
    received_at TIMESTAMP WITH TIME ZONE NOT NULL,
    retried_at TIMESTAMP WITH TIME ZONE
);
CREATE INDEX idx_dead_letter_status_received ON dead_letter_events(status, received_at DESC);
