package com.portfolio.banking.ledger;

import org.springframework.stereotype.Service;
import java.math.BigDecimal;
import java.util.UUID;

@Service
public class LedgerService {
    private final LedgerRepository entries;
    public LedgerService(LedgerRepository entries){this.entries=entries;}
    public void post(UUID transferId,UUID sourceId,UUID destinationId,BigDecimal amount){
        entries.save(new LedgerEntry(transferId,sourceId,LedgerEntry.Direction.DEBIT,amount));
        entries.save(new LedgerEntry(transferId,destinationId,LedgerEntry.Direction.CREDIT,amount));
    }
    public boolean balanced(UUID transferId){
        BigDecimal debits=entries.findByTransferId(transferId).stream().filter(e->e.getDirection()==LedgerEntry.Direction.DEBIT).map(LedgerEntry::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        BigDecimal credits=entries.findByTransferId(transferId).stream().filter(e->e.getDirection()==LedgerEntry.Direction.CREDIT).map(LedgerEntry::getAmount).reduce(BigDecimal.ZERO,BigDecimal::add);
        return debits.compareTo(credits)==0;
    }
}

