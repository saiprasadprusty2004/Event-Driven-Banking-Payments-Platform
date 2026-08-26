package com.portfolio.banking.beneficiary;

import com.portfolio.banking.auth.UserAccount;
import com.portfolio.banking.shared.RateLimiter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.time.Duration;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/beneficiaries")
public class BeneficiaryController {
    private final BeneficiaryService service; private final RateLimiter limiter;
    public BeneficiaryController(BeneficiaryService service,RateLimiter limiter){this.service=service;this.limiter=limiter;}
    @GetMapping List<BeneficiaryService.View> list(@AuthenticationPrincipal UserAccount user){return service.list(user.getId());}
    @PostMapping BeneficiaryService.View create(@AuthenticationPrincipal UserAccount user,@Valid @RequestBody Create body){
        limiter.check("beneficiary",user.getId().toString(),20, Duration.ofHours(1),false);return service.create(user.getId(),body.accountNumber(),body.nickname());}
    @PutMapping("/{id}") BeneficiaryService.View rename(@AuthenticationPrincipal UserAccount user,@PathVariable UUID id,@Valid @RequestBody Rename body){return service.rename(user.getId(),id,body.nickname());}
    @DeleteMapping("/{id}") void delete(@AuthenticationPrincipal UserAccount user,@PathVariable UUID id){service.delete(user.getId(),id);}
    public record Create(@NotBlank @Size(max=20) String accountNumber,@NotBlank @Size(max=80) String nickname){}
    public record Rename(@NotBlank @Size(max=80) String nickname){}
}
