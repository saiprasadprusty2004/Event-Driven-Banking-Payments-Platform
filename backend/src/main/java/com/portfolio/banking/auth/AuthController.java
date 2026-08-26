package com.portfolio.banking.auth;

import com.portfolio.banking.shared.ApiException;
import com.portfolio.banking.shared.RateLimiter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.Duration;

@RestController
@RequestMapping("/api/v1/auth")
public class AuthController {
    private static final String REFRESH_COOKIE = "banking_refresh";
    private final AuthService auth;
    private final RateLimiter limiter;
    private final long refreshDays;
    private final boolean secureCookie;

    public AuthController(AuthService auth, RateLimiter limiter, @Value("${app.jwt.refresh-days}") long refreshDays,
                          @Value("${app.cookie.secure:false}") boolean secureCookie) {
        this.auth = auth; this.limiter = limiter; this.refreshDays = refreshDays; this.secureCookie=secureCookie;
    }

    @PostMapping("/register")
    ResponseEntity<AuthDtos.AuthResponse> register(@Valid @RequestBody AuthDtos.RegisterRequest body, HttpServletRequest request) {
        limiter.check("register", request.getRemoteAddr(), 5, Duration.ofHours(1), true);
        return response(auth.register(body));
    }

    @PostMapping("/login")
    ResponseEntity<AuthDtos.AuthResponse> login(@Valid @RequestBody AuthDtos.LoginRequest body, HttpServletRequest request) {
        limiter.check("login", request.getRemoteAddr() + ":" + body.email().toLowerCase(), 10, Duration.ofMinutes(15), true);
        return response(auth.login(body));
    }

    @PostMapping("/refresh")
    ResponseEntity<AuthDtos.AuthResponse> refresh(@CookieValue(name=REFRESH_COOKIE, required=false) String refresh) {
        if (refresh == null) throw new ApiException(org.springframework.http.HttpStatus.UNAUTHORIZED, "MISSING_REFRESH_TOKEN", "Refresh token is missing");
        return response(auth.refresh(refresh));
    }

    @PostMapping("/logout")
    ResponseEntity<Void> logout(@CookieValue(name=REFRESH_COOKIE, required=false) String refresh) {
        auth.logout(refresh);
        return ResponseEntity.noContent().header(HttpHeaders.SET_COOKIE, cookie("", Duration.ZERO).toString()).build();
    }

    @GetMapping("/me")
    AuthDtos.UserView me(@AuthenticationPrincipal UserAccount user) { return AuthDtos.UserView.from(user); }

    private ResponseEntity<AuthDtos.AuthResponse> response(AuthDtos.TokenPair pair) {
        return ResponseEntity.ok().header(HttpHeaders.SET_COOKIE, cookie(pair.refreshToken(), Duration.ofDays(refreshDays)).toString())
                .body(new AuthDtos.AuthResponse(pair.accessToken(), pair.user()));
    }

    private ResponseCookie cookie(String value, Duration age) {
        return ResponseCookie.from(REFRESH_COOKIE, value).httpOnly(true).secure(secureCookie).sameSite("Strict")
                .path("/api/v1/auth").maxAge(age).build();
    }
}
