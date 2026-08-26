package com.portfolio.banking.account;

import com.portfolio.banking.auth.UserAccount;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequestMapping("/api/v1/accounts")
public class AccountController {
    private final AccountService service;
    public AccountController(AccountService service){this.service=service;}
    @GetMapping List<AccountService.AccountView> list(@AuthenticationPrincipal UserAccount user){return service.list(user.getId());}
}

