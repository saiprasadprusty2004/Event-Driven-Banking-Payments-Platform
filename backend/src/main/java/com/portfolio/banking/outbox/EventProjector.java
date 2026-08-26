package com.portfolio.banking.outbox;

import com.portfolio.banking.audit.AuditService;
import com.portfolio.banking.notification.NotificationService;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class EventProjector {
    public static final String CONSUMER="notification-audit-projector";
    private final ProcessedEventRepository processed;private final NotificationService notifications;private final AuditService audit;
    public EventProjector(ProcessedEventRepository processed,NotificationService notifications,AuditService audit){this.processed=processed;this.notifications=notifications;this.audit=audit;}
    @Transactional
    public void project(EventEnvelope event){
        var key=new ProcessedEvent.Key(event.eventId(),CONSUMER);if(processed.existsById(key))return;
        String title=event.eventType().equals("TRANSFER_COMPLETED")?"Transfer completed":"Transfer rejected";
        notifications.create(event.userId(),event.eventId(),title,event.payload());
        audit.record(event.userId(),"EVENT_PROJECTED","TRANSFER",event.aggregateId(),event.eventType(),event.correlationId());
        processed.save(new ProcessedEvent(event.eventId(),CONSUMER));
    }
}

