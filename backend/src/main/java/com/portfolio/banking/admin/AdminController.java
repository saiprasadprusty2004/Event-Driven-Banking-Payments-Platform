package com.portfolio.banking.admin;

import com.portfolio.banking.audit.AuditEvent;
import com.portfolio.banking.audit.AuditService;
import com.portfolio.banking.fraud.FraudDecision;
import com.portfolio.banking.fraud.FraudRule;
import com.portfolio.banking.fraud.FraudService;
import com.portfolio.banking.outbox.OutboxEvent;
import com.portfolio.banking.outbox.OutboxService;
import com.portfolio.banking.outbox.DeadLetterEvent;
import com.portfolio.banking.outbox.DeadLetterService;
import com.portfolio.banking.shared.PageResponse;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import org.springframework.data.domain.PageRequest;
import org.springframework.web.bind.annotation.*;
import java.math.BigDecimal;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/admin")
public class AdminController {
    private final FraudService fraud;private final AuditService audit;private final OutboxService outbox;private final DeadLetterService deadLetters;
    public AdminController(FraudService fraud,AuditService audit,OutboxService outbox,DeadLetterService deadLetters){this.fraud=fraud;this.audit=audit;this.outbox=outbox;this.deadLetters=deadLetters;}
    @GetMapping("/fraud-rules") List<FraudService.RuleView> rules(){return fraud.listRules();}
    @PutMapping("/fraud-rules/{type}") FraudService.RuleView update(@PathVariable FraudRule.Type type,@Valid @RequestBody RuleUpdate body){return fraud.update(type,new FraudService.UpdateRule(body.enabled(),body.threshold(),body.windowMinutes()));}
    @GetMapping("/fraud-decisions") PageResponse<FraudDecision> decisions(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return PageResponse.from(fraud.decisions(page,Math.min(size,100)));}
    @GetMapping("/audit-events") PageResponse<AuditEvent> audit(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return PageResponse.from(audit.list(PageRequest.of(page,Math.min(size,100))));}
    @GetMapping("/outbox") PageResponse<OutboxEvent> outbox(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return PageResponse.from(outbox.list(PageRequest.of(page,Math.min(size,100))));}
    @PostMapping("/outbox/{id}/retry") void retry(@PathVariable UUID id){outbox.retry(id);}
    @GetMapping("/dead-letters") PageResponse<DeadLetterEvent> deadLetters(@RequestParam(defaultValue="0") int page,@RequestParam(defaultValue="20") int size){return PageResponse.from(deadLetters.list(PageRequest.of(page,Math.min(size,100))));}
    @PostMapping("/dead-letters/{id}/retry") void retryDeadLetter(@PathVariable UUID id) throws Exception {deadLetters.retry(id);}
    @GetMapping("/summary") Map<String,Long> summary(){return Map.of("failedOutboxEvents",outbox.failedCount(),"deadLetterEvents",deadLetters.pendingCount());}
    public record RuleUpdate(boolean enabled,@DecimalMin("0.00") BigDecimal threshold,Integer windowMinutes){}
}
