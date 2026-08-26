package com.portfolio.banking.transfer;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface TransferRepository extends JpaRepository<Transfer,UUID>{
    Optional<Transfer> findByUserIdAndIdempotencyKey(UUID userId,String idempotencyKey);
    Optional<Transfer> findByIdAndUserId(UUID id,UUID userId);
    Page<Transfer> findByUserIdOrderByCreatedAtDesc(UUID userId,Pageable pageable);
    long countByUserIdAndCreatedAtAfter(UUID userId,Instant after);
    @Query("select coalesce(sum(t.amount),0) from Transfer t where t.userId=:userId and t.status=com.portfolio.banking.transfer.Transfer.Status.COMPLETED and t.createdAt>=:after")
    BigDecimal completedTotalAfter(@Param("userId") UUID userId,@Param("after") Instant after);
}

