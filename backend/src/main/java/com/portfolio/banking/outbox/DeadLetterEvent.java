package com.portfolio.banking.outbox;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "dead_letter_events")
public class DeadLetterEvent {
    public enum Status { RECEIVED, RETRIED }

    @Id @Column(name = "event_id") private UUID eventId;
    @Column(name = "event_type", nullable = false) private String eventType;
    @Column(name = "aggregate_id", nullable = false) private UUID aggregateId;
    @Column(name = "correlation_id", nullable = false) private String correlationId;
    @Column(name = "occurred_at", nullable = false) private Instant occurredAt;
    @Column(name = "schema_version", nullable = false) private int schemaVersion;
    @Column(name = "user_id", nullable = false) private UUID userId;
    @Column(nullable = false, columnDefinition = "text") private String payload;
    @Column(name = "dlt_topic", nullable = false) private String dltTopic;
    @Column(name = "dlt_partition", nullable = false) private int dltPartition;
    @Column(name = "dlt_offset", nullable = false) private long dltOffset;
    @Column(name = "error_message") private String errorMessage;
    @Enumerated(EnumType.STRING) @Column(nullable = false) private Status status;
    @Column(name = "retry_count", nullable = false) private int retryCount;
    @Column(name = "received_at", nullable = false) private Instant receivedAt;
    @Column(name = "retried_at") private Instant retriedAt;

    protected DeadLetterEvent() {}

    public DeadLetterEvent(EventEnvelope event, String topic, int partition, long offset, String error) {
        this.eventId = event.eventId(); this.eventType = event.eventType(); this.aggregateId = event.aggregateId();
        this.correlationId = event.correlationId(); this.occurredAt = event.occurredAt(); this.schemaVersion = event.schemaVersion();
        this.userId = event.userId(); this.payload = event.payload(); this.status = Status.RECEIVED; this.receivedAt = Instant.now();
        redelivered(topic, partition, offset, error);
    }

    public void redelivered(String topic, int partition, long offset, String error) {
        this.dltTopic = topic; this.dltPartition = partition; this.dltOffset = offset;
        this.errorMessage = error == null ? null : error.substring(0, Math.min(error.length(), 1000));
        this.status = Status.RECEIVED; this.receivedAt = Instant.now();
    }

    public EventEnvelope envelope() { return new EventEnvelope(eventId, eventType, aggregateId, correlationId, occurredAt, schemaVersion, userId, payload); }
    public void retried() { status = Status.RETRIED; retryCount++; retriedAt = Instant.now(); }
    public UUID getEventId(){return eventId;} public String getEventType(){return eventType;} public UUID getAggregateId(){return aggregateId;}
    public String getCorrelationId(){return correlationId;} public String getPayload(){return payload;} public String getDltTopic(){return dltTopic;}
    public int getDltPartition(){return dltPartition;} public long getDltOffset(){return dltOffset;} public String getErrorMessage(){return errorMessage;}
    public Status getStatus(){return status;} public int getRetryCount(){return retryCount;} public Instant getReceivedAt(){return receivedAt;} public Instant getRetriedAt(){return retriedAt;}
}
