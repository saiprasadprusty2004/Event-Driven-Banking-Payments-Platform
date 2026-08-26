package com.portfolio.banking.transfer;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="transfers")
public class Transfer {
    public enum Status { COMPLETED, REJECTED }
    @Id private UUID id;
    @Column(name="user_id",nullable=false) private UUID userId;
    @Column(name="source_account_id",nullable=false) private UUID sourceAccountId;
    @Column(name="destination_account_id",nullable=false) private UUID destinationAccountId;
    @Column(name="beneficiary_id",nullable=false) private UUID beneficiaryId;
    @Column(nullable=false,precision=19,scale=2) private BigDecimal amount;
    @Column(nullable=false) private String currency;
    private String reference;
    @Enumerated(EnumType.STRING) @Column(nullable=false) private Status status;
    @Column(name="rejection_reason") private String rejectionReason;
    @Column(name="idempotency_key",nullable=false) private String idempotencyKey;
    @Column(name="request_hash",nullable=false) private String requestHash;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="completed_at") private Instant completedAt;
    protected Transfer(){}
    public Transfer(UUID userId,UUID sourceId,UUID destinationId,UUID beneficiaryId,BigDecimal amount,String reference,String key,String hash){
        this.id=UUID.randomUUID();this.userId=userId;this.sourceAccountId=sourceId;this.destinationAccountId=destinationId;
        this.beneficiaryId=beneficiaryId;this.amount=amount;this.currency="INR";this.reference=reference;
        this.idempotencyKey=key;this.requestHash=hash;this.createdAt=Instant.now();
    }
    public void complete(){status=Status.COMPLETED;completedAt=Instant.now();}
    public void reject(String reason){status=Status.REJECTED;rejectionReason=reason;}
    public UUID getId(){return id;} public UUID getUserId(){return userId;} public UUID getSourceAccountId(){return sourceAccountId;}
    public UUID getDestinationAccountId(){return destinationAccountId;} public UUID getBeneficiaryId(){return beneficiaryId;}
    public BigDecimal getAmount(){return amount;} public String getCurrency(){return currency;} public String getReference(){return reference;}
    public Status getStatus(){return status;} public String getRejectionReason(){return rejectionReason;} public String getRequestHash(){return requestHash;}
    public Instant getCreatedAt(){return createdAt;} public Instant getCompletedAt(){return completedAt;}
}

