package com.portfolio.banking.fraud;

import com.portfolio.banking.beneficiary.Beneficiary;
import com.portfolio.banking.shared.ApiException;
import com.portfolio.banking.transfer.TransferRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.time.*;
import java.util.List;
import java.util.UUID;

@Service
public class FraudService {
    private final FraudRuleRepository rules; private final FraudDecisionRepository decisions; private final TransferRepository transfers;
    public FraudService(FraudRuleRepository rules,FraudDecisionRepository decisions,TransferRepository transfers){this.rules=rules;this.decisions=decisions;this.transfers=transfers;}
    @Transactional(readOnly=true)
    public List<FraudRule.Type> evaluate(UUID userId, BigDecimal amount, Beneficiary beneficiary){
        Instant now=Instant.now();
        return rules.findAllByOrderByRuleType().stream().filter(FraudRule::isEnabled).filter(rule->switch(rule.getRuleType()){
            case MAX_AMOUNT -> amount.compareTo(rule.getThresholdValue())>0;
            case VELOCITY_COUNT -> transfers.countByUserIdAndCreatedAtAfter(userId,now.minus(Duration.ofMinutes(rule.getWindowMinutes())))>=rule.getThresholdValue().longValue();
            case DAILY_TOTAL -> transfers.completedTotalAfter(userId,LocalDate.now(ZoneOffset.UTC).atStartOfDay().toInstant(ZoneOffset.UTC)).add(amount).compareTo(rule.getThresholdValue())>0;
            case MIN_BENEFICIARY_AGE_MINUTES -> beneficiary.getCreatedAt().isAfter(now.minus(Duration.ofMinutes(rule.getThresholdValue().longValue())));
        }).map(FraudRule::getRuleType).toList();
    }
    public void record(UUID transferId,List<FraudRule.Type> matches){decisions.save(new FraudDecision(transferId,matches.isEmpty()?FraudDecision.Decision.ALLOW:FraudDecision.Decision.REJECT,matches.stream().map(Enum::name).reduce((a,b)->a+","+b).orElse(null)));}
    @Transactional(readOnly=true) public List<RuleView> listRules(){return rules.findAllByOrderByRuleType().stream().map(RuleView::from).toList();}
    @Transactional public RuleView update(FraudRule.Type type,UpdateRule command){
        if(command.threshold().signum()<0) throw ApiException.badRequest("INVALID_THRESHOLD","Threshold must not be negative");
        if(type==FraudRule.Type.VELOCITY_COUNT&&(command.windowMinutes()==null||command.windowMinutes()<1)) throw ApiException.badRequest("INVALID_WINDOW","Velocity rule requires a positive window");
        FraudRule rule=rules.findAllByOrderByRuleType().stream().filter(r->r.getRuleType()==type).findFirst().orElseThrow();
        rule.configure(command.enabled(),command.threshold(),command.windowMinutes());return RuleView.from(rule);
    }
    @Transactional(readOnly=true) public org.springframework.data.domain.Page<FraudDecision> decisions(int page,int size){return decisions.findAllByOrderByCreatedAtDesc(PageRequest.of(page,size));}
    public record UpdateRule(boolean enabled,BigDecimal threshold,Integer windowMinutes){}
    public record RuleView(FraudRule.Type type,boolean enabled,BigDecimal threshold,Integer windowMinutes,String description,Instant updatedAt){
        static RuleView from(FraudRule r){return new RuleView(r.getRuleType(),r.isEnabled(),r.getThresholdValue(),r.getWindowMinutes(),r.getDescription(),r.getUpdatedAt());}
    }
}
