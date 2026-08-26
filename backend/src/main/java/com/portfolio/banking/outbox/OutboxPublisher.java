package com.portfolio.banking.outbox;

import com.portfolio.banking.transfer.TransferRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

@Component
@ConditionalOnProperty(name="app.processing-mode",havingValue="async",matchIfMissing=true)
public class OutboxPublisher {
    private final OutboxRepository events; private final TransferRepository transfers; private final KafkaTemplate<String,EventEnvelope> kafka;
    private final String topic; private final int maxAttempts;
    public OutboxPublisher(OutboxRepository events,TransferRepository transfers,KafkaTemplate<String,EventEnvelope> kafka,
                           @Value("${app.outbox.topic}") String topic,@Value("${app.outbox.max-attempts}") int maxAttempts){
        this.events=events;this.transfers=transfers;this.kafka=kafka;this.topic=topic;this.maxAttempts=maxAttempts;
    }
    @Scheduled(fixedDelayString="${app.outbox.fixed-delay-ms}")
    @Transactional
    public void publish(){
        for(OutboxEvent event:events.lockPendingBatch()){
            event.attempting();
            try{
                var transfer=transfers.findById(event.getAggregateId()).orElseThrow();
                kafka.send(topic,event.getAggregateId().toString(),event.envelope(transfer.getUserId())).get();
                event.published();
            }catch(Exception error){event.failed(error,maxAttempts);}
        }
    }
}
