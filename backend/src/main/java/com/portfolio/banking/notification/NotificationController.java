package com.portfolio.banking.notification;

import com.portfolio.banking.auth.UserAccount;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/v1/notifications")
public class NotificationController {
    private final NotificationService service;public NotificationController(NotificationService service){this.service=service;}
    @GetMapping List<Notification> list(@AuthenticationPrincipal UserAccount user){return service.list(user.getId());}
    @PatchMapping("/{id}/read") void read(@AuthenticationPrincipal UserAccount user,@PathVariable UUID id){service.read(user.getId(),id);}
}

