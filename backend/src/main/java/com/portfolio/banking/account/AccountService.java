package com.portfolio.banking.account;

import com.portfolio.banking.shared.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.security.SecureRandom;
import java.util.List;
import java.util.UUID;

@Service
public class AccountService {
    private final AccountRepository accounts;
    private final SecureRandom random = new SecureRandom();
    public AccountService(AccountRepository accounts){this.accounts=accounts;}

    @Transactional
    public BankAccount createFor(UUID userId){
        String number;
        do { number="91" + String.format("%010d", Math.abs(random.nextLong()) % 10_000_000_000L); }
        while(accounts.findByAccountNumber(number).isPresent());
        return accounts.save(new BankAccount(userId, number));
    }

    @Transactional(readOnly=true)
    public List<AccountView> list(UUID userId){return accounts.findByUserIdOrderByCreatedAt(userId).stream().map(AccountView::from).toList();}

    @Transactional(readOnly=true)
    public BankAccount owned(UUID accountId, UUID userId){
        BankAccount account=accounts.findById(accountId).orElseThrow(()->ApiException.notFound("Account not found"));
        if(!account.getUserId().equals(userId)) throw ApiException.forbidden("This account does not belong to you");
        return account;
    }

    @Transactional
    public void seedBalance(UUID accountId, BigDecimal amount){accounts.findById(accountId).orElseThrow().credit(amount);}

    public record AccountView(UUID id,String accountNumber,String accountType,String currency,BigDecimal balance){
        static AccountView from(BankAccount account){return new AccountView(account.getId(),account.getAccountNumber(),account.getAccountType(),account.getCurrency(),account.getBalance());}
    }
}

