package com.portfolio.banking.fraud;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;
import java.util.UUID;

public final class FraudRepositories { private FraudRepositories(){} }

interface FraudRuleRepository extends JpaRepository<FraudRule,UUID>{ List<FraudRule> findAllByOrderByRuleType(); }
interface FraudDecisionRepository extends JpaRepository<FraudDecision,UUID>{ Page<FraudDecision> findAllByOrderByCreatedAtDesc(Pageable pageable); }

