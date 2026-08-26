package com.portfolio.banking.notification;

import com.portfolio.banking.shared.ApiException;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.util.List;
import java.util.UUID;

interface NotificationRepository extends JpaRepository<Notification,UUID>{
    List<Notification> findByUserIdOrderByCreatedAtDesc(UUID userId);
    boolean existsByEventIdAndUserId(UUID eventId,UUID userId);
}

@Service
public class NotificationService {
    private final NotificationRepository notifications;
    public NotificationService(NotificationRepository notifications){this.notifications=notifications;}
    public void create(UUID userId,UUID eventId,String title,String message){if(!notifications.existsByEventIdAndUserId(eventId,userId))notifications.save(new Notification(userId,eventId,title,message));}
    @Transactional(readOnly=true) public List<Notification> list(UUID userId){return notifications.findByUserIdOrderByCreatedAtDesc(userId);}
    @Transactional public void read(UUID userId,UUID id){var n=notifications.findById(id).orElseThrow(()->ApiException.notFound("Notification not found"));if(!n.getUserId().equals(userId))throw ApiException.forbidden("Notification does not belong to you");n.read();}
}

