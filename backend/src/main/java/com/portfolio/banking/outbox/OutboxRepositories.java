package com.portfolio.banking.outbox;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import java.util.List;
import java.util.UUID;

public final class OutboxRepositories { private OutboxRepositories(){} }
interface OutboxRepository extends JpaRepository<OutboxEvent,UUID>{
    @Query(value="SELECT * FROM outbox_events WHERE status='PENDING' ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 50",nativeQuery=true)
    List<OutboxEvent> lockPendingBatch();
    Page<OutboxEvent> findAllByOrderByCreatedAtDesc(Pageable pageable);
    long countByStatus(OutboxEvent.Status status);
}
interface ProcessedEventRepository extends JpaRepository<ProcessedEvent,ProcessedEvent.Key>{}
interface DeadLetterRepository extends JpaRepository<DeadLetterEvent,UUID>{
    Page<DeadLetterEvent> findAllByOrderByReceivedAtDesc(Pageable pageable);
    long countByStatus(DeadLetterEvent.Status status);
}
