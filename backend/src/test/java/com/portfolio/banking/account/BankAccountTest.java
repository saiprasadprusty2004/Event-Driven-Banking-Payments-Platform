package com.portfolio.banking.account;

import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;

class BankAccountTest {
    @Test void debitAndCreditUseExactDecimalArithmetic(){
        var account=new BankAccount(UUID.randomUUID(),"911234567890");
        account.credit(new BigDecimal("100.10"));account.debit(new BigDecimal("0.10"));
        assertThat(account.getBalance()).isEqualByComparingTo("100.00");
    }
}

