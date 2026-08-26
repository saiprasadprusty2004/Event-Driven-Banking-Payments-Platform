package com.portfolio.banking.fraud;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="fraud_decisions")
public class FraudDecision {
    public enum Decision { ALLOW, REJECT }
    @Id private UUID id;
    @Column(name="transfer_id",nullable=false) private UUID transferId;
    @Enumerated(EnumType.STRING) @Column(nullable=false) private Decision decision;
    @Column(name="matched_rules") private String matchedRules;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    protected FraudDecision(){}
    public FraudDecision(UUID transferId,Decision decision,String matchedRules){this.id=UUID.randomUUID();this.transferId=transferId;this.decision=decision;this.matchedRules=matchedRules;this.createdAt=Instant.now();}
    public UUID getId(){return id;} public UUID getTransferId(){return transferId;} public Decision getDecision(){return decision;} public String getMatchedRules(){return matchedRules;} public Instant getCreatedAt(){return createdAt;}
}

