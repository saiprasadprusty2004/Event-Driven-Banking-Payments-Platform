package com.portfolio.banking.shared;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

import java.time.Duration;

@Component
public class RateLimiter {
    private final StringRedisTemplate redis;

    public RateLimiter(StringRedisTemplate redis) { this.redis = redis; }

    public void check(String bucket, String subject, long limit, Duration window, boolean failClosed) {
        String key = "rate:" + bucket + ":" + subject;
        try {
            Long count = redis.opsForValue().increment(key);
            if (count != null && count == 1) redis.expire(key, window);
            if (count != null && count > limit) {
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "RATE_LIMITED", "Too many requests; try again later");
            }
        } catch (ApiException exception) {
            throw exception;
        } catch (RuntimeException unavailable) {
            if (failClosed) {
                throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "RATE_LIMIT_UNAVAILABLE",
                        "The request cannot be safely processed while rate limiting is unavailable");
            }
        }
    }
}

