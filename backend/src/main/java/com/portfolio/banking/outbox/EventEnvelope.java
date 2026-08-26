package com.portfolio.banking.outbox;

import java.time.Instant;
import java.util.UUID;

public record EventEnvelope(UUID eventId,String eventType,UUID aggregateId,String correlationId,Instant occurredAt,
                            int schemaVersion,UUID userId,String payload) {}

