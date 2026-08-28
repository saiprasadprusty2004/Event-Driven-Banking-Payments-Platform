import { randomUUID } from 'node:crypto';
import { one, transaction } from './db.js';
import { jsonMoney, camelRow, badRequest, conflict, notFound, forbidden } from './shared.js';

export const accountView = row => ({ id:row.id,accountNumber:row.account_number,accountType:row.account_type,currency:row.currency,balance:jsonMoney(row.balance) });
const beneficiaryView = row => ({ id:row.id,nickname:row.nickname,accountNumber:row.account_number,destinationAccountId:row.destination_account_id,createdAt:row.created_at });
const beneficiarySelect = 'SELECT b.*,a.account_number FROM beneficiaries b JOIN bank_accounts a ON a.id=b.destination_account_id';
export function createBanking(pool) {
  return {
    async accounts(userId) { return (await pool.query('SELECT * FROM bank_accounts WHERE user_id=$1 ORDER BY created_at',[userId])).rows.map(accountView); },
    async beneficiaries(userId) {
      return (await pool.query(`${beneficiarySelect} WHERE b.owner_user_id=$1 AND b.status='ACTIVE' ORDER BY b.created_at DESC`,[userId])).rows.map(beneficiaryView);
    },
    async createBeneficiary(userId,accountNumber,nickname) {
      try {
        return await transaction(pool, async db => {
          const destination = await one(db,'SELECT * FROM bank_accounts WHERE account_number=$1',[accountNumber]);
          if (!destination) throw notFound('Destination account not found');
          if (destination.user_id === userId) throw badRequest('SELF_BENEFICIARY','Your own account cannot be a beneficiary');
          const row = await one(db,`INSERT INTO beneficiaries(id,owner_user_id,destination_account_id,nickname,status,created_at)
            VALUES($1,$2,$3,$4,'ACTIVE',now()) RETURNING *`,[randomUUID(),userId,destination.id,nickname]);
          return beneficiaryView({...row,account_number:destination.account_number});
        });
      } catch (error) {
        if (error.code === '23505') throw conflict('BENEFICIARY_EXISTS','Beneficiary already exists');
        throw error;
      }
    },
    async renameBeneficiary(userId,id,nickname) {
      return transaction(pool, async db => {
        const row = await one(db,"UPDATE beneficiaries SET nickname=$1 WHERE id=$2 AND owner_user_id=$3 AND status='ACTIVE' RETURNING *",[nickname,id,userId]);
        if (!row) throw notFound('Active beneficiary not found');
        const account = await one(db,'SELECT account_number FROM bank_accounts WHERE id=$1',[row.destination_account_id]);
        return beneficiaryView({...row,...account});
      });
    },
    async deleteBeneficiary(userId,id) {
      const result = await pool.query("UPDATE beneficiaries SET status='DELETED',deleted_at=now() WHERE id=$1 AND owner_user_id=$2 AND status='ACTIVE'",[id,userId]);
      if (!result.rowCount) throw notFound('Active beneficiary not found');
    },
    async notifications(userId) {
      return (await pool.query('SELECT id,user_id,title,message,read_at,created_at FROM notifications WHERE user_id=$1 ORDER BY created_at DESC',[userId])).rows.map(camelRow);
    },
    async readNotification(userId,id) {
      const row = await one(pool,'SELECT user_id FROM notifications WHERE id=$1',[id]);
      if (!row) throw notFound('Notification not found');
      if (row.user_id !== userId) throw forbidden('Notification does not belong to you');
      await pool.query('UPDATE notifications SET read_at=now() WHERE id=$1 AND user_id=$2',[id,userId]);
    },
  };
}
