package com.portfolio.banking.notification;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="notifications")
public class Notification {
    @Id private UUID id;
    @Column(name="user_id",nullable=false) private UUID userId;
    @Column(name="event_id",nullable=false) private UUID eventId;
    @Column(nullable=false) private String title;
    @Column(nullable=false) private String message;
    @Column(name="read_at") private Instant readAt;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    protected Notification(){}
    public Notification(UUID userId,UUID eventId,String title,String message){this.id=UUID.randomUUID();this.userId=userId;this.eventId=eventId;this.title=title;this.message=message;this.createdAt=Instant.now();}
    public void read(){readAt=Instant.now();}
    public UUID getId(){return id;}public UUID getUserId(){return userId;}public String getTitle(){return title;}public String getMessage(){return message;}public Instant getReadAt(){return readAt;}public Instant getCreatedAt(){return createdAt;}
}

