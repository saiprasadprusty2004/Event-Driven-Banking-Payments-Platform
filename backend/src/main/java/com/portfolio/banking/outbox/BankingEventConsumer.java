package com.portfolio.banking.outbox;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Component;

@Component
@ConditionalOnProperty(name="app.processing-mode",havingValue="async",matchIfMissing=true)
public class BankingEventConsumer {
    private final EventProjector projector;private final BenchmarkFailureInjector injector;
    public BankingEventConsumer(EventProjector projector,ObjectProvider<BenchmarkFailureInjector> injector){this.projector=projector;this.injector=injector.getIfAvailable();}
    @KafkaListener(topics="${app.outbox.topic}") public void consume(EventEnvelope event){if(injector!=null)injector.maybeFail();projector.project(event);}
}
