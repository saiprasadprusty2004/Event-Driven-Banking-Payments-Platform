package com.portfolio.banking.beneficiary;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name="beneficiaries")
public class Beneficiary {
    public enum Status { ACTIVE, DELETED }
    @Id private UUID id;
    @Column(name="owner_user_id",nullable=false) private UUID ownerUserId;
    @Column(name="destination_account_id",nullable=false) private UUID destinationAccountId;
    @Column(nullable=false) private String nickname;
    @Enumerated(EnumType.STRING) @Column(nullable=false) private Status status;
    @Column(name="created_at",nullable=false) private Instant createdAt;
    @Column(name="deleted_at") private Instant deletedAt;
    protected Beneficiary(){}
    public Beneficiary(UUID ownerUserId,UUID destinationAccountId,String nickname){
        this.id=UUID.randomUUID();this.ownerUserId=ownerUserId;this.destinationAccountId=destinationAccountId;
        this.nickname=nickname;this.status=Status.ACTIVE;this.createdAt=Instant.now();
    }
    public UUID getId(){return id;} public UUID getOwnerUserId(){return ownerUserId;} public UUID getDestinationAccountId(){return destinationAccountId;}
    public String getNickname(){return nickname;} public Status getStatus(){return status;} public Instant getCreatedAt(){return createdAt;}
    public void rename(String value){this.nickname=value;} public void delete(){this.status=Status.DELETED;this.deletedAt=Instant.now();}
}

