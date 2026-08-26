package com.portfolio.banking.auth;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public final class AuthDtos {
    private AuthDtos() {}
    public record RegisterRequest(@NotBlank @Size(max=120) String fullName,
                                  @NotBlank @Email @Size(max=254) String email,
                                  @NotBlank @Size(min=10,max=72) String password) {}
    public record LoginRequest(@NotBlank @Email String email, @NotBlank String password) {}
    public record UserView(UUID id, String email, String fullName, UserAccount.Role role) {
        public static UserView from(UserAccount user) { return new UserView(user.getId(), user.getEmail(), user.getFullName(), user.getRole()); }
    }
    public record AuthResponse(String accessToken, UserView user) {}
    public record TokenPair(String accessToken, String refreshToken, UserView user) {}
}

