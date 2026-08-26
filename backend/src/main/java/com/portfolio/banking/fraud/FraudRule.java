package com.portfolio.banking.fraud;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="fraud_rules")
public class FraudRule {
    public enum Type { MAX_AMOUNT, VELOCITY_COUNT, DAILY_TOTAL, MIN_BENEFICIARY_AGE_MINUTES }
    @Id private UUID id;
    @Enumerated(EnumType.STRING) @Column(name="rule_type",nullable=false,unique=true) private Type ruleType;
    @Column(nullable=false) private boolean enabled;
    @Column(name="threshold_value",nullable=false,precision=19,scale=2) private BigDecimal thresholdValue;
    @Column(name="window_minutes") private Integer windowMinutes;
    @Column(nullable=false) private String description;
    @Column(name="updated_at",nullable=false) private Instant updatedAt;
    @Version private long version;
    protected FraudRule(){}
    public Type getRuleType(){return ruleType;} public boolean isEnabled(){return enabled;} public BigDecimal getThresholdValue(){return thresholdValue;}
    public Integer getWindowMinutes(){return windowMinutes;} public String getDescription(){return description;} public Instant getUpdatedAt(){return updatedAt;}
    public void configure(boolean enabled,BigDecimal threshold,Integer window){this.enabled=enabled;this.thresholdValue=threshold;this.windowMinutes=window;this.updatedAt=Instant.now();}
}

