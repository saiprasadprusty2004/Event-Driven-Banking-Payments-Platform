package com.portfolio.banking.audit;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="audit_events")
public class AuditEvent {
    @Id private UUID id;
    @Column(name="actor_id") private UUID actorId;
    @Column(name="event_type",nullable=false) private String eventType;
    @Column(name="aggregate_type",nullable=false) private String aggregateType;
    @Column(name="aggregate_id") private UUID aggregateId;
    private String details;
    @Column(name="correlation_id") private String correlationId;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    protected AuditEvent(){}
    public AuditEvent(UUID actorId,String eventType,String aggregateType,UUID aggregateId,String details,String correlationId){
        this.id=UUID.randomUUID();this.actorId=actorId;this.eventType=eventType;this.aggregateType=aggregateType;
        this.aggregateId=aggregateId;this.details=details;this.correlationId=correlationId;this.createdAt=Instant.now();
    }
    public UUID getId(){return id;} public UUID getActorId(){return actorId;} public String getEventType(){return eventType;}
    public String getAggregateType(){return aggregateType;} public UUID getAggregateId(){return aggregateId;} public String getDetails(){return details;}
    public String getCorrelationId(){return correlationId;} public Instant getCreatedAt(){return createdAt;}
}

