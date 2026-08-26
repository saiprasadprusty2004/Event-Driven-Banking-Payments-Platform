package com.portfolio.banking.audit;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.UUID;

interface AuditRepository extends JpaRepository<AuditEvent,UUID>{Page<AuditEvent> findAllByOrderByCreatedAtDesc(Pageable pageable);}

@Service
public class AuditService {
    private final AuditRepository audit;
    public AuditService(AuditRepository audit){this.audit=audit;}
    public AuditEvent record(UUID actor,String type,String aggregate,UUID aggregateId,String details,String correlation){return audit.save(new AuditEvent(actor,type,aggregate,aggregateId,details,correlation));}
    @Transactional(readOnly=true) public Page<AuditEvent> list(Pageable pageable){return audit.findAllByOrderByCreatedAtDesc(pageable);}
}

