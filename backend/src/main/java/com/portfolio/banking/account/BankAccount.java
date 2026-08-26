package com.portfolio.banking.account;

import jakarta.persistence.*;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "bank_accounts")
public class BankAccount {
    @Id private UUID id;
    @Column(name="user_id", nullable=false) private UUID userId;
    @Column(name="account_number", nullable=false, unique=true) private String accountNumber;
    @Column(name="account_type", nullable=false) private String accountType;
    @Column(nullable=false) private String currency;
    @Column(nullable=false, precision=19, scale=2) private BigDecimal balance;
    @Version private long version;
    @Column(name="created_at", nullable=false) private Instant createdAt;

    protected BankAccount() {}
    public BankAccount(UUID userId, String accountNumber) {
        this.id=UUID.randomUUID(); this.userId=userId; this.accountNumber=accountNumber;
        this.accountType="SAVINGS"; this.currency="INR"; this.balance=new BigDecimal("0.00"); this.createdAt=Instant.now();
    }
    public UUID getId(){return id;} public UUID getUserId(){return userId;} public String getAccountNumber(){return accountNumber;}
    public String getAccountType(){return accountType;} public String getCurrency(){return currency;} public BigDecimal getBalance(){return balance;}
    public Instant getCreatedAt(){return createdAt;}
    public void debit(BigDecimal amount){this.balance=this.balance.subtract(amount);}
    public void credit(BigDecimal amount){this.balance=this.balance.add(amount);}
}

