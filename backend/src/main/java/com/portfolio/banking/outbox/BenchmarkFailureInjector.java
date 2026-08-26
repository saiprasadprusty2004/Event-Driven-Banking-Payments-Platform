package com.portfolio.banking.outbox;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import java.util.concurrent.atomic.AtomicLong;

@Component
@Profile("benchmark")
public class BenchmarkFailureInjector {
    private final long every;private final AtomicLong count=new AtomicLong();
    public BenchmarkFailureInjector(@Value("${app.failure-injection.every-n:0}") long every){this.every=every;}
    public void maybeFail(){if(every>0&&count.incrementAndGet()%every==0)throw new IllegalStateException("Injected benchmark consumer failure");}
}
