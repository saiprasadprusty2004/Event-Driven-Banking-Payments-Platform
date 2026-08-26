package com.portfolio.banking.beneficiary;

import com.portfolio.banking.account.AccountRepository;
import com.portfolio.banking.shared.ApiException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class BeneficiaryService {
    private final BeneficiaryRepository beneficiaries; private final AccountRepository accounts;
    public BeneficiaryService(BeneficiaryRepository beneficiaries,AccountRepository accounts){this.beneficiaries=beneficiaries;this.accounts=accounts;}
    @Transactional(readOnly=true)
    public List<View> list(UUID userId){return beneficiaries.findByOwnerUserIdAndStatusOrderByCreatedAtDesc(userId,Beneficiary.Status.ACTIVE).stream().map(this::view).toList();}
    @Transactional
    public View create(UUID userId,String accountNumber,String nickname){
        var destination=accounts.findByAccountNumber(accountNumber).orElseThrow(()->ApiException.notFound("Destination account not found"));
        if(destination.getUserId().equals(userId)) throw ApiException.badRequest("SELF_BENEFICIARY","Your own account cannot be a beneficiary");
        if(beneficiaries.existsByOwnerUserIdAndDestinationAccountId(userId,destination.getId())) throw ApiException.conflict("BENEFICIARY_EXISTS","Beneficiary already exists");
        return view(beneficiaries.save(new Beneficiary(userId,destination.getId(),nickname)));
    }
    @Transactional
    public View rename(UUID userId,UUID id,String nickname){var value=active(id,userId);value.rename(nickname);return view(value);}
    @Transactional public void delete(UUID userId,UUID id){active(id,userId).delete();}
    @Transactional(readOnly=true) public Beneficiary active(UUID id,UUID userId){return beneficiaries.findByIdAndOwnerUserIdAndStatus(id,userId,Beneficiary.Status.ACTIVE).orElseThrow(()->ApiException.notFound("Active beneficiary not found"));}
    private View view(Beneficiary value){var account=accounts.findById(value.getDestinationAccountId()).orElseThrow();return new View(value.getId(),value.getNickname(),account.getAccountNumber(),account.getId(),value.getCreatedAt());}
    public record View(UUID id,String nickname,String accountNumber,UUID destinationAccountId,Instant createdAt){}
}

