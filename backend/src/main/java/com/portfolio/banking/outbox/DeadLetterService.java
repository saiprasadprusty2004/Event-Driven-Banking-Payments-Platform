package com.portfolio.banking.outbox;

import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.stream.StreamSupport;

@Service
public class DeadLetterService {
    private final DeadLetterRepository deadLetters;
    private final KafkaTemplate<String, EventEnvelope> kafka;
    private final String sourceTopic;

    public DeadLetterService(DeadLetterRepository deadLetters, KafkaTemplate<String, EventEnvelope> kafka,
                             @Value("${app.outbox.topic}") String sourceTopic) {
        this.deadLetters = deadLetters; this.kafka = kafka; this.sourceTopic = sourceTopic;
    }

    @KafkaListener(topics = "${app.outbox.topic}.DLT", groupId = "banking-dlt-monitor")
    @Transactional
    public void capture(ConsumerRecord<String, EventEnvelope> record) {
        var event = record.value();
        String error = StreamSupport.stream(record.headers().spliterator(), false)
                .filter(header -> header.key().toLowerCase().contains("exception") && header.key().toLowerCase().contains("message"))
                .map(header -> new String(header.value(), StandardCharsets.UTF_8)).findFirst().orElse("Consumer retries exhausted");
        var stored = deadLetters.findById(event.eventId()).orElse(null);
        if (stored == null) deadLetters.save(new DeadLetterEvent(event, record.topic(), record.partition(), record.offset(), error));
        else stored.redelivered(record.topic(), record.partition(), record.offset(), error);
    }

    @Transactional(readOnly = true)
    public Page<DeadLetterEvent> list(Pageable page) { return deadLetters.findAllByOrderByReceivedAtDesc(page); }

    @Transactional
    public void retry(UUID eventId) throws Exception {
        var event = deadLetters.findById(eventId).orElseThrow();
        kafka.send(sourceTopic, event.getAggregateId().toString(), event.envelope()).get();
        event.retried();
    }

    public long pendingCount() { return deadLetters.countByStatus(DeadLetterEvent.Status.RECEIVED); }
}
