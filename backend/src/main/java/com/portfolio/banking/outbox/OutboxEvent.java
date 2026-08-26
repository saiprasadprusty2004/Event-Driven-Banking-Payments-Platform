package com.portfolio.banking.outbox;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="outbox_events")
public class OutboxEvent {
    public enum Status { PENDING, PUBLISHED, FAILED }
    @Id private UUID id;
    @Column(name="event_type",nullable=false) private String eventType;
    @Column(name="aggregate_id",nullable=false) private UUID aggregateId;
    @Column(name="correlation_id",nullable=false) private String correlationId;
    @Column(name="schema_version",nullable=false) private int schemaVersion;
    @Column(nullable=false,columnDefinition="text") private String payload;
    @Enumerated(EnumType.STRING) @Column(nullable=false) private Status status;
    @Column(nullable=false) private int attempts;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="last_attempt_at") private Instant lastAttemptAt;
    @Column(name="published_at") private Instant publishedAt;
    @Column(name="last_error") private String lastError;
    protected OutboxEvent(){}
    public OutboxEvent(String type,UUID aggregateId,String correlation,String payload){
        this.id=UUID.randomUUID();this.eventType=type;this.aggregateId=aggregateId;this.correlationId=correlation;
        this.schemaVersion=1;this.payload=payload;this.status=Status.PENDING;this.createdAt=Instant.now();
    }
    public EventEnvelope envelope(UUID userId){return new EventEnvelope(id,eventType,aggregateId,correlationId,createdAt,schemaVersion,userId,payload);}
    public void attempting(){attempts++;lastAttemptAt=Instant.now();}
    public void published(){status=Status.PUBLISHED;publishedAt=Instant.now();lastError=null;}
    public void failed(Throwable error,int max){lastError=String.valueOf(error.getMessage());if(lastError.length()>1000)lastError=lastError.substring(0,1000);status=attempts>=max?Status.FAILED:Status.PENDING;}
    public void retry(){status=Status.PENDING;attempts=0;lastError=null;}
    public UUID getId(){return id;} public String getEventType(){return eventType;} public UUID getAggregateId(){return aggregateId;}
    public String getCorrelationId(){return correlationId;} public int getSchemaVersion(){return schemaVersion;} public String getPayload(){return payload;}
    public Status getStatus(){return status;} public int getAttempts(){return attempts;} public Instant getCreatedAt(){return createdAt;}
    public Instant getLastAttemptAt(){return lastAttemptAt;} public Instant getPublishedAt(){return publishedAt;} public String getLastError(){return lastError;}
}
