package com.portfolio.banking.ledger;

import jakarta.persistence.*;
import org.hibernate.annotations.Immutable;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Immutable
@Table(name="ledger_entries")
public class LedgerEntry {
    public enum Direction { DEBIT, CREDIT }
    @Id private UUID id;
    @Column(name="transfer_id",nullable=false,updatable=false) private UUID transferId;
    @Column(name="account_id",nullable=false,updatable=false) private UUID accountId;
    @Enumerated(EnumType.STRING) @Column(nullable=false,updatable=false) private Direction direction;
    @Column(nullable=false,precision=19,scale=2,updatable=false) private BigDecimal amount;
    @Column(nullable=false,updatable=false) private String currency;
    @Column(name="created_at",nullable=false,updatable=false) private Instant createdAt;
    protected LedgerEntry(){}
    public LedgerEntry(UUID transferId,UUID accountId,Direction direction,BigDecimal amount){
        this.id=UUID.randomUUID();this.transferId=transferId;this.accountId=accountId;this.direction=direction;
        this.amount=amount;this.currency="INR";this.createdAt=Instant.now();
    }
    public Direction getDirection(){return direction;} public BigDecimal getAmount(){return amount;} public UUID getTransferId(){return transferId;}
}
