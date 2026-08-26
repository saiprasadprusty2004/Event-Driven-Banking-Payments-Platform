package com.portfolio.banking.beneficiary;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BeneficiaryRepository extends JpaRepository<Beneficiary,UUID>{
    List<Beneficiary> findByOwnerUserIdAndStatusOrderByCreatedAtDesc(UUID ownerUserId,Beneficiary.Status status);
    Optional<Beneficiary> findByIdAndOwnerUserIdAndStatus(UUID id,UUID ownerUserId,Beneficiary.Status status);
    boolean existsByOwnerUserIdAndDestinationAccountId(UUID ownerUserId,UUID destinationAccountId);
}

