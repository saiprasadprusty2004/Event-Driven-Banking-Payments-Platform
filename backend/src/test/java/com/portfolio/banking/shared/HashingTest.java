package com.portfolio.banking.shared;

import org.junit.jupiter.api.Test;
import static org.assertj.core.api.Assertions.assertThat;

class HashingTest {
    @Test void sha256IsStableAndHexEncoded(){
        assertThat(Hashing.sha256("banking")).isEqualTo("68ba9b33ad38d5d4587dec011e8425d82ce82bc5a4ba405d30d670e85eae92e1");
    }
}
