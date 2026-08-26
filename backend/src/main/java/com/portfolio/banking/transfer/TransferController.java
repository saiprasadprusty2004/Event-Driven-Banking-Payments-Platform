package com.portfolio.banking.transfer;

import com.portfolio.banking.auth.UserAccount;
import com.portfolio.banking.shared.PageResponse;
import com.portfolio.banking.shared.RateLimiter;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.*;
import java.time.Duration;
import java.util.UUID;

@Validated
@RestController
@RequestMapping("/api/v1/transfers")
public class TransferController {
    private final TransferService service;private final RateLimiter limiter;
    public TransferController(TransferService service,RateLimiter limiter){this.service=service;this.limiter=limiter;}
    @PostMapping
    TransferDtos.View transfer(@AuthenticationPrincipal UserAccount user,
                               @RequestHeader("Idempotency-Key") @Size(min=8,max=120) String key,
                               @Valid @RequestBody TransferDtos.Create body){
        limiter.check("transfer",user.getId().toString(),60, Duration.ofMinutes(1),true);
        try{return service.execute(user.getId(),key,body);}catch(DataIntegrityViolationException collision){return service.replay(user.getId(),key,body);}
    }
    @GetMapping PageResponse<TransferDtos.View> list(@AuthenticationPrincipal UserAccount user,@RequestParam(defaultValue="0") @Min(0) int page,@RequestParam(defaultValue="20") @Min(1) @Max(100) int size){return PageResponse.from(service.list(user.getId(),page,size));}
    @GetMapping("/{id}") TransferDtos.View one(@AuthenticationPrincipal UserAccount user,@PathVariable UUID id){return service.one(user.getId(),id);}
}

