package com.portfolio.banking.auth;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class JwtServiceTest {
    @Test void signedTokenRoundTripsUserIdentity(){
        var jwt=new JwtService("01234567890123456789012345678901",15);
        var user=new UserAccount("person@example.com","hash","Person",UserAccount.Role.CUSTOMER);
        var claims=jwt.parse(jwt.create(user));
        assertThat(claims.getSubject()).isEqualTo(user.getId().toString());
        assertThat(claims.get("role",String.class)).isEqualTo("CUSTOMER");
    }
}

