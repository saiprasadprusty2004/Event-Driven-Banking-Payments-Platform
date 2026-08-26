package com.portfolio.banking;

import com.portfolio.banking.account.AccountRepository;
import com.portfolio.banking.account.AccountService;
import com.portfolio.banking.auth.UserAccount;
import com.portfolio.banking.auth.UserRepository;
import com.portfolio.banking.beneficiary.BeneficiaryService;
import com.portfolio.banking.fraud.FraudService;
import com.portfolio.banking.ledger.LedgerRepository;
import com.portfolio.banking.transfer.TransferDtos;
import com.portfolio.banking.transfer.TransferRepository;
import com.portfolio.banking.transfer.TransferService;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.math.BigDecimal;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;

import static org.assertj.core.api.Assertions.assertThat;

@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("test")
@SpringBootTest(properties = {
        "app.demo-data=false",
        "app.processing-mode=sync",
        "spring.kafka.listener.auto-startup=false"
})
class TransferConcurrencyIntegrationTest {
    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:17.6-alpine");

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry properties) {
        properties.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        properties.add("spring.datasource.username", POSTGRES::getUsername);
        properties.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired UserRepository users;
    @Autowired AccountService accountService;
    @Autowired AccountRepository accounts;
    @Autowired BeneficiaryService beneficiaryService;
    @Autowired FraudService fraud;
    @Autowired TransferService transfers;
    @Autowired TransferRepository transferRepository;
    @Autowired LedgerRepository ledgerEntries;
    @Autowired PasswordEncoder passwords;

    @Test
    void concurrentTransfersConserveValueAndProduceBalancedPostings() throws Exception {
        var sender = users.save(new UserAccount("load-sender@bank.local", passwords.encode("Customer@123"), "Load Sender", UserAccount.Role.CUSTOMER));
        var recipient = users.save(new UserAccount("load-recipient@bank.local", passwords.encode("Customer@123"), "Load Recipient", UserAccount.Role.CUSTOMER));
        var source = accountService.createFor(sender.getId());
        var destination = accountService.createFor(recipient.getId());
        accountService.seedBalance(source.getId(), new BigDecimal("100.00"));
        var beneficiary = beneficiaryService.create(sender.getId(), destination.getAccountNumber(), "Load recipient");
        fraud.listRules().forEach(rule -> fraud.update(rule.type(), new FraudService.UpdateRule(false, rule.threshold(), rule.windowMinutes())));

        var executor = Executors.newFixedThreadPool(20);
        try {
            var jobs = IntStream.range(0, 50)
                    .mapToObj(index -> executor.submit(() -> transfers.execute(
                            sender.getId(),
                            "concurrency-" + index,
                            new TransferDtos.Create(source.getId(), beneficiary.id(), new BigDecimal("1.00"), "concurrency test")
                    )))
                    .toList();
            for (var job : jobs) assertThat(job.get(30, TimeUnit.SECONDS).status().name()).isEqualTo("COMPLETED");
        } finally {
            executor.shutdownNow();
        }

        var reloadedSource = accounts.findById(source.getId()).orElseThrow();
        var reloadedDestination = accounts.findById(destination.getId()).orElseThrow();
        assertThat(reloadedSource.getBalance()).isEqualByComparingTo("50.00");
        assertThat(reloadedDestination.getBalance()).isEqualByComparingTo("50.00");
        assertThat(reloadedSource.getBalance().add(reloadedDestination.getBalance())).isEqualByComparingTo("100.00");
        assertThat(transferRepository.count()).isEqualTo(50);
        assertThat(ledgerEntries.count()).isEqualTo(100);

        var first = new TransferDtos.Create(source.getId(), beneficiary.id(), new BigDecimal("1.00"), "replay test");
        var original = transfers.execute(sender.getId(), "same-key", first);
        var replay = transfers.execute(sender.getId(), "same-key", first);
        assertThat(replay.id()).isEqualTo(original.id());
        assertThat(replay.idempotentReplay()).isTrue();
    }
}
