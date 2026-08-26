package com.portfolio.banking.outbox;

import jakarta.persistence.*;
import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="processed_events")
public class ProcessedEvent {
    @EmbeddedId private Key id;
    @Column(name="processed_at",nullable=false) private Instant processedAt;
    protected ProcessedEvent(){}
    public ProcessedEvent(UUID eventId,String consumer){this.id=new Key(eventId,consumer);this.processedAt=Instant.now();}
    @Embeddable public record Key(@Column(name="event_id") UUID eventId,@Column(name="consumer_name") String consumerName) implements Serializable {}
}

