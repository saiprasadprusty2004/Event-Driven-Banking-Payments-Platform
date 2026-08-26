package com.portfolio.banking.transfer;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Digits;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

public final class TransferDtos {
    private TransferDtos(){}
    public record Create(@NotNull UUID sourceAccountId,@NotNull UUID beneficiaryId,
                         @NotNull @DecimalMin("0.01") @Digits(integer=17,fraction=2) BigDecimal amount,
                         @Size(max=140) String reference){}
    public record View(UUID id,UUID sourceAccountId,UUID destinationAccountId,UUID beneficiaryId,BigDecimal amount,
                       String currency,String reference,Transfer.Status status,String rejectionReason,Instant createdAt,Instant completedAt,boolean idempotentReplay){
        public static View from(Transfer t,boolean replay){return new View(t.getId(),t.getSourceAccountId(),t.getDestinationAccountId(),t.getBeneficiaryId(),t.getAmount(),t.getCurrency(),t.getReference(),t.getStatus(),t.getRejectionReason(),t.getCreatedAt(),t.getCompletedAt(),replay);}
    }
}

