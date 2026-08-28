import { randomUUID } from 'node:crypto';
import { transaction, one } from './db.js';
import { money, decimal, jsonMoney, sha256, uuid, badRequest, notFound, forbidden, conflict, page } from './shared.js';
import { evaluateFraud, recordDecision } from './fraud.js';
import { audit, emit } from './events.js';

export function transferCommand(body) {
  const amount = money(body.amount);
  if (body.reference != null && (typeof body.reference !== 'string' || body.reference.length > 140)) throw badRequest('VALIDATION_FAILED','reference must be at most 140 characters');
  return { sourceAccountId: uuid(body.sourceAccountId,'sourceAccountId'), beneficiaryId: uuid(body.beneficiaryId,'beneficiaryId'),
    amount: decimal(amount), reference: body.reference ?? null };
}
export function requestHash(command) {
  const canonicalAmount = decimal(money(command.amount)).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1');
  return sha256(`${command.sourceAccountId}|${command.beneficiaryId}|${canonicalAmount}|${command.reference ?? ''}`);
}
export const transferView = (t, replay = false) => ({ id:t.id,sourceAccountId:t.source_account_id,destinationAccountId:t.destination_account_id,
  beneficiaryId:t.beneficiary_id,amount:jsonMoney(t.amount),currency:t.currency,reference:t.reference,status:t.status,
  rejectionReason:t.rejection_reason,createdAt:t.created_at,completedAt:t.completed_at,idempotentReplay:replay });
function replay(row, hash) {
  if (row.request_hash !== hash) throw conflict('IDEMPOTENCY_KEY_REUSED','Idempotency key was already used with a different request');
  return transferView(row,true);
}
export async function executeTransfer(db, config, userId, key, command) {
  const hash = requestHash(command);
  // Serialize a customer's commands, including fraud velocity across multiple source accounts.
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`transfer-user:${userId}`]);
  const previous = await one(db,'SELECT * FROM transfers WHERE user_id=$1 AND idempotency_key=$2',[userId,key]);
  if (previous) return replay(previous,hash);
  const beneficiary = await one(db,"SELECT * FROM beneficiaries WHERE id=$1 AND owner_user_id=$2 AND status='ACTIVE' FOR SHARE",[command.beneficiaryId,userId]);
  if (!beneficiary) throw notFound('Active beneficiary not found');
  if (command.sourceAccountId === beneficiary.destination_account_id) throw badRequest('SELF_TRANSFER','Source and destination must differ');
  const locked = (await db.query('SELECT * FROM bank_accounts WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE',[[command.sourceAccountId,beneficiary.destination_account_id]])).rows;
  if (locked.length !== 2) throw notFound('Source or destination account not found');
  const source = locked.find(a => a.id === command.sourceAccountId);
  const destination = locked.find(a => a.id === beneficiary.destination_account_id);
  if (source.user_id !== userId) throw forbidden('Source account does not belong to you');
  const amount = money(command.amount);
  const matches = await evaluateFraud(db,userId,amount,beneficiary);
  const reason = matches.length ? `Rejected by fraud rules: ${matches.join(', ')}` : null;
  if (!matches.length && money(source.balance,true) < amount) throw badRequest('INSUFFICIENT_FUNDS','Available balance is insufficient');
  const transfer = await one(db, `INSERT INTO transfers(id,user_id,source_account_id,destination_account_id,beneficiary_id,amount,currency,
    reference,status,rejection_reason,idempotency_key,request_hash,created_at,completed_at)
    VALUES($1,$2,$3,$4,$5,$6,'INR',$7,$8::varchar,$9,$10,$11,now(),CASE WHEN $8::varchar='COMPLETED' THEN now() ELSE NULL END) RETURNING *`,
    [randomUUID(),userId,source.id,destination.id,beneficiary.id,decimal(amount),command.reference,reason ? 'REJECTED' : 'COMPLETED',reason,key,hash]);
  if (!reason) {
    for (const [account, sign] of [[source,-1],[destination,1]]) {
      const result = await db.query('UPDATE bank_accounts SET balance=balance+($1::numeric * $2),version=version+1 WHERE id=$3 AND version=$4', [decimal(amount),sign,account.id,account.version]);
      if (result.rowCount !== 1) throw new Error('Stale account version');
    }
    await db.query(`INSERT INTO ledger_entries(id,transfer_id,account_id,direction,amount,currency,created_at)
      VALUES($1,$2,$3,'DEBIT',$4,'INR',now()),($5,$2,$6,'CREDIT',$4,'INR',now())`,[randomUUID(),transfer.id,source.id,decimal(amount),randomUUID(),destination.id]);
  }
  await recordDecision(db,transfer.id,matches);
  await audit(db,userId,`TRANSFER_${transfer.status}`,transfer.id,reason ?? `INR ${decimal(amount)}`,key);
  await emit(db,transfer,config);
  return transferView(transfer);
}
export function createTransfers(pool, config) {
  return {
    execute: (userId,key,command) => transaction(pool, db => executeTransfer(db,config,userId,key,command)),
    list: (userId,paging) => page(pool,'transfers',paging,'WHERE user_id=$1',[userId], row => transferView(row)),
    async one(userId,id) {
      const row = await one(pool,'SELECT * FROM transfers WHERE id=$1 AND user_id=$2',[id,userId]);
      if (!row) throw notFound('Transfer not found');
      return transferView(row);
    },
  };
}
