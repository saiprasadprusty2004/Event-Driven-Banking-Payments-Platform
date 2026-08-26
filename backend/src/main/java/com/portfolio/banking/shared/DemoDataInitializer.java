package com.portfolio.banking.shared;

import com.portfolio.banking.account.AccountService;
import com.portfolio.banking.auth.UserAccount;
import com.portfolio.banking.auth.UserRepository;
import com.portfolio.banking.beneficiary.BeneficiaryService;
import com.portfolio.banking.fraud.FraudRule;
import com.portfolio.banking.fraud.FraudService;
import com.portfolio.banking.transfer.TransferDtos;
import com.portfolio.banking.transfer.TransferService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import java.math.BigDecimal;

@Component
public class DemoDataInitializer implements ApplicationRunner {
    private final boolean enabled;private final UserRepository users;private final PasswordEncoder passwords;private final AccountService accounts;
    private final BeneficiaryService beneficiaries;private final TransferService transfers;private final FraudService fraud;
    public DemoDataInitializer(@Value("${app.demo-data:true}") boolean enabled,UserRepository users,PasswordEncoder passwords,
                               AccountService accounts,BeneficiaryService beneficiaries,TransferService transfers,FraudService fraud){
        this.enabled=enabled;this.users=users;this.passwords=passwords;this.accounts=accounts;this.beneficiaries=beneficiaries;this.transfers=transfers;this.fraud=fraud;
    }
    @Override public void run(ApplicationArguments args){
        if(!enabled||users.count()>0)return;
        var alice=users.save(new UserAccount("customer@bank.local",passwords.encode("Customer@123"),"Asha Customer",UserAccount.Role.CUSTOMER));
        var bob=users.save(new UserAccount("recipient@bank.local",passwords.encode("Customer@123"),"Ravi Recipient",UserAccount.Role.CUSTOMER));
        users.save(new UserAccount("admin@bank.local",passwords.encode("Admin@123"),"Platform Administrator",UserAccount.Role.ADMIN));
        var aliceAccount=accounts.createFor(alice.getId());var bobAccount=accounts.createFor(bob.getId());
        accounts.seedBalance(aliceAccount.getId(),new BigDecimal("250000.00"));accounts.seedBalance(bobAccount.getId(),new BigDecimal("50000.00"));
        var beneficiary=beneficiaries.create(alice.getId(),bobAccount.getAccountNumber(),"Ravi");
        fraud.update(FraudRule.Type.MIN_BENEFICIARY_AGE_MINUTES,new FraudService.UpdateRule(true,BigDecimal.ZERO,null));
        transfers.execute(alice.getId(),"demo-seed-transfer-0001",new TransferDtos.Create(aliceAccount.getId(),beneficiary.id(),new BigDecimal("2500.00"),"Demo transfer"));
        fraud.update(FraudRule.Type.MIN_BENEFICIARY_AGE_MINUTES,new FraudService.UpdateRule(true,BigDecimal.ONE,null));
    }
}
