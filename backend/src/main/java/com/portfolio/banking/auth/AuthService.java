package com.portfolio.banking.auth;

import com.portfolio.banking.account.AccountService;
import com.portfolio.banking.shared.ApiException;
import com.portfolio.banking.shared.Hashing;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Base64;
import java.util.UUID;

@Service
public class AuthService {
    private final UserRepository users;
    private final RefreshTokenRepository refreshTokens;
    private final PasswordEncoder passwords;
    private final AuthenticationManager authenticationManager;
    private final JwtService jwt;
    private final AccountService accounts;
    private final long refreshDays;
    private final SecureRandom random = new SecureRandom();

    public AuthService(UserRepository users, RefreshTokenRepository refreshTokens, PasswordEncoder passwords,
                       AuthenticationManager authenticationManager, JwtService jwt, AccountService accounts,
                       @Value("${app.jwt.refresh-days}") long refreshDays) {
        this.users = users; this.refreshTokens = refreshTokens; this.passwords = passwords;
        this.authenticationManager = authenticationManager; this.jwt = jwt; this.accounts = accounts; this.refreshDays = refreshDays;
    }

    @Transactional
    public AuthDtos.TokenPair register(AuthDtos.RegisterRequest request) {
        if (users.existsByEmailIgnoreCase(request.email())) throw ApiException.conflict("EMAIL_EXISTS", "An account already uses this email");
        UserAccount user = users.save(new UserAccount(request.email(), passwords.encode(request.password()), request.fullName(), UserAccount.Role.CUSTOMER));
        accounts.createFor(user.getId());
        return tokens(user);
    }

    @Transactional
    public AuthDtos.TokenPair login(AuthDtos.LoginRequest request) {
        authenticationManager.authenticate(new UsernamePasswordAuthenticationToken(request.email(), request.password()));
        UserAccount user = users.findByEmailIgnoreCase(request.email()).orElseThrow();
        return tokens(user);
    }

    @Transactional
    public AuthDtos.TokenPair refresh(String rawToken) {
        RefreshToken stored = refreshTokens.findByTokenHash(Hashing.sha256(rawToken))
                .orElseThrow(() -> new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Refresh token is invalid"));
        if (!stored.active()) throw new ApiException(HttpStatus.UNAUTHORIZED, "INVALID_REFRESH_TOKEN", "Refresh token is expired or revoked");
        stored.revoke();
        UserAccount user = users.findById(stored.getUserId()).orElseThrow();
        return tokens(user);
    }

    @Transactional
    public void logout(String rawToken) {
        if (rawToken == null) return;
        refreshTokens.findByTokenHash(Hashing.sha256(rawToken)).ifPresent(RefreshToken::revoke);
    }

    private AuthDtos.TokenPair tokens(UserAccount user) {
        byte[] bytes = new byte[48]; random.nextBytes(bytes);
        String raw = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
        refreshTokens.save(new RefreshToken(user.getId(), Hashing.sha256(raw), Instant.now().plus(refreshDays, ChronoUnit.DAYS)));
        return new AuthDtos.TokenPair(jwt.create(user), raw, AuthDtos.UserView.from(user));
    }
}

