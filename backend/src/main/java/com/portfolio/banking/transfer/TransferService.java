package com.portfolio.banking.transfer;

import com.portfolio.banking.account.AccountRepository;
import com.portfolio.banking.audit.AuditService;
import com.portfolio.banking.beneficiary.BeneficiaryService;
import com.portfolio.banking.fraud.FraudRule;
import com.portfolio.banking.fraud.FraudService;
import com.portfolio.banking.ledger.LedgerService;
import com.portfolio.banking.outbox.EventProjector;
import com.portfolio.banking.outbox.OutboxService;
import com.portfolio.banking.shared.ApiException;
import com.portfolio.banking.shared.Hashing;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;

@Service
public class TransferService {
    private final TransferRepository transfers;private final AccountRepository accounts;private final BeneficiaryService beneficiaries;
    private final FraudService fraud;private final LedgerService ledger;private final AuditService audit;private final OutboxService outbox;
    private final EventProjector projector;private final boolean synchronous;
    public TransferService(TransferRepository transfers,AccountRepository accounts,BeneficiaryService beneficiaries,FraudService fraud,
                           LedgerService ledger,AuditService audit,OutboxService outbox,EventProjector projector,
                           @Value("${app.processing-mode:async}") String processingMode){
        this.transfers=transfers;this.accounts=accounts;this.beneficiaries=beneficiaries;this.fraud=fraud;this.ledger=ledger;
        this.audit=audit;this.outbox=outbox;this.projector=projector;this.synchronous="sync".equalsIgnoreCase(processingMode);
    }

    @Transactional
    public TransferDtos.View execute(UUID userId,String key,TransferDtos.Create command){
        String hash=requestHash(command);
        Optional<Transfer> previous=transfers.findByUserIdAndIdempotencyKey(userId,key);
        if(previous.isPresent()) return replay(previous.get(),hash);

        var beneficiary=beneficiaries.active(command.beneficiaryId(),userId);
        List<UUID> ids=List.of(command.sourceAccountId(),beneficiary.getDestinationAccountId()).stream().sorted().toList();
        var locked=accounts.lockAllByIdOrdered(ids);
        if(locked.size()!=2) throw ApiException.notFound("Source or destination account not found");
        var source=locked.stream().filter(a->a.getId().equals(command.sourceAccountId())).findFirst().orElseThrow();
        var destination=locked.stream().filter(a->a.getId().equals(beneficiary.getDestinationAccountId())).findFirst().orElseThrow();
        if(!source.getUserId().equals(userId)) throw ApiException.forbidden("Source account does not belong to you");
        if(source.getId().equals(destination.getId())) throw ApiException.badRequest("SELF_TRANSFER","Source and destination must differ");
        BigDecimal amount=command.amount().setScale(2, RoundingMode.UNNECESSARY);

        Transfer transfer=new Transfer(userId,source.getId(),destination.getId(),beneficiary.getId(),amount,command.reference(),key,hash);
        List<FraudRule.Type> matches=fraud.evaluate(userId,amount,beneficiary);
        if(!matches.isEmpty()){
            String reason="Rejected by fraud rules: "+matches.stream().map(Enum::name).reduce((a,b)->a+", "+b).orElse("");
            transfer.reject(reason);transfers.saveAndFlush(transfer);fraud.record(transfer.getId(),matches);
            audit.record(userId,"TRANSFER_REJECTED","TRANSFER",transfer.getId(),reason,key);
            emit(transfer,"TRANSFER_REJECTED","Transfer of INR "+amount+" was rejected",key);
            return TransferDtos.View.from(transfer,false);
        }
        if(source.getBalance().compareTo(amount)<0) throw ApiException.badRequest("INSUFFICIENT_FUNDS","Available balance is insufficient");
        source.debit(amount);destination.credit(amount);transfer.complete();transfers.saveAndFlush(transfer);
        ledger.post(transfer.getId(),source.getId(),destination.getId(),amount);
        if(!ledger.balanced(transfer.getId())) throw new IllegalStateException("Ledger postings are not balanced");
        fraud.record(transfer.getId(),List.of());
        audit.record(userId,"TRANSFER_COMPLETED","TRANSFER",transfer.getId(),"INR "+amount,key);
        emit(transfer,"TRANSFER_COMPLETED","Transfer of INR "+amount+" completed successfully",key);
        return TransferDtos.View.from(transfer,false);
    }

    private void emit(Transfer transfer,String type,String message,String correlation){
        var event=outbox.add(type,transfer.getId(),correlation,message);
        if(synchronous){projector.project(event.envelope(transfer.getUserId()));event.published();}
    }

    @Transactional(readOnly=true)
    public TransferDtos.View replay(UUID userId,String key,TransferDtos.Create command){
        return transfers.findByUserIdAndIdempotencyKey(userId,key).map(t->replay(t,requestHash(command)))
                .orElseThrow(()->ApiException.conflict("IDEMPOTENCY_RACE","The original request is still being committed; retry shortly"));
    }
    private TransferDtos.View replay(Transfer transfer,String hash){
        if(!transfer.getRequestHash().equals(hash)) throw ApiException.conflict("IDEMPOTENCY_KEY_REUSED","Idempotency key was already used with a different request");
        return TransferDtos.View.from(transfer,true);
    }
    @Transactional(readOnly=true) public Page<TransferDtos.View> list(UUID userId,int page,int size){return transfers.findByUserIdOrderByCreatedAtDesc(userId,PageRequest.of(page,size)).map(t->TransferDtos.View.from(t,false));}
    @Transactional(readOnly=true) public TransferDtos.View one(UUID userId,UUID id){return transfers.findByIdAndUserId(id,userId).map(t->TransferDtos.View.from(t,false)).orElseThrow(()->ApiException.notFound("Transfer not found"));}
    private String requestHash(TransferDtos.Create c){return Hashing.sha256(c.sourceAccountId()+"|"+c.beneficiaryId()+"|"+c.amount().stripTrailingZeros().toPlainString()+"|"+Objects.toString(c.reference(),""));}
}

