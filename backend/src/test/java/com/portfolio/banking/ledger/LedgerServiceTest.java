package com.portfolio.banking.ledger;

import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.*;

class LedgerServiceTest {
    @Test void postsEqualDebitAndCredit(){
        LedgerRepository repo=mock(LedgerRepository.class);var service=new LedgerService(repo);UUID transfer=UUID.randomUUID();
        service.post(transfer,UUID.randomUUID(),UUID.randomUUID(),new BigDecimal("42.50"));
        verify(repo,times(2)).save(any(LedgerEntry.class));
    }
    @Test void detectsUnbalancedEntries(){
        LedgerRepository repo=mock(LedgerRepository.class);UUID transfer=UUID.randomUUID();
        when(repo.findByTransferId(transfer)).thenReturn(List.of(new LedgerEntry(transfer,UUID.randomUUID(),LedgerEntry.Direction.DEBIT,BigDecimal.TEN)));
        assertThat(new LedgerService(repo).balanced(transfer)).isFalse();
    }
}

