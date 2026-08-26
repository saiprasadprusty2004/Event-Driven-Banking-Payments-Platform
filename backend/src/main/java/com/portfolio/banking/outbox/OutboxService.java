package com.portfolio.banking.outbox;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;

@Service
public class OutboxService {
    private final OutboxRepository outbox;
    public OutboxService(OutboxRepository outbox){this.outbox=outbox;}
    public OutboxEvent add(String type,UUID aggregateId,String correlation,String payload){return outbox.save(new OutboxEvent(type,aggregateId,correlation,payload));}
    @Transactional(readOnly=true) public Page<OutboxEvent> list(Pageable page){return outbox.findAllByOrderByCreatedAtDesc(page);}
    @Transactional public void retry(UUID id){OutboxEvent event=outbox.findById(id).orElseThrow();if(event.getStatus()==OutboxEvent.Status.FAILED)event.retry();}
    public long failedCount(){return outbox.countByStatus(OutboxEvent.Status.FAILED);}
}

