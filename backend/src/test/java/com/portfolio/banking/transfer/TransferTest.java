package com.portfolio.banking.transfer;

import org.junit.jupiter.api.Test;
import java.math.BigDecimal;
import java.util.UUID;
import static org.assertj.core.api.Assertions.assertThat;

class TransferTest {
    @Test void completionAndRejectionAreExplicitTerminalStates(){
        var completed=transfer();completed.complete();assertThat(completed.getStatus()).isEqualTo(Transfer.Status.COMPLETED);assertThat(completed.getCompletedAt()).isNotNull();
        var rejected=transfer();rejected.reject("risk");assertThat(rejected.getStatus()).isEqualTo(Transfer.Status.REJECTED);assertThat(rejected.getRejectionReason()).isEqualTo("risk");
    }
    private Transfer transfer(){return new Transfer(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),BigDecimal.ONE,"test","key-12345","hash");}
}

