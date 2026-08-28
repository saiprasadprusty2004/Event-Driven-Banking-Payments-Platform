import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { transaction, one } from './db.js';
import { createAccount } from './auth.js';
import { executeTransfer } from './transfers.js';

export async function seedDemo(pool,config) {
  if (!config.demoData) return;
  await transaction(pool,async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('banking-demo-seed'))");
    if ((await one(db,'SELECT count(*) FROM app_users')).count !== '0') return;
    const customerHash = await bcrypt.hash('Customer@123',12), adminHash = await bcrypt.hash('Admin@123',12);
    const users = [];
    for (const [email,name,role,hash] of [['customer@bank.local','Asha Customer','CUSTOMER',customerHash],['recipient@bank.local','Ravi Recipient','CUSTOMER',customerHash],['admin@bank.local','Platform Administrator','ADMIN',adminHash]]) {
      users.push(await one(db,`INSERT INTO app_users(id,email,password_hash,full_name,role,created_at) VALUES($1,$2,$3,$4,$5,now()) RETURNING *`,[randomUUID(),email,hash,name,role]));
    }
    const source = await createAccount(db,users[0].id), destination = await createAccount(db,users[1].id);
    await db.query('UPDATE bank_accounts SET balance=$1,version=version+1 WHERE id=$2',['250000.00',source.id]);
    await db.query('UPDATE bank_accounts SET balance=$1,version=version+1 WHERE id=$2',['50000.00',destination.id]);
    const beneficiary = await one(db,`INSERT INTO beneficiaries(id,owner_user_id,destination_account_id,nickname,status,created_at)
      VALUES($1,$2,$3,'Ravi','ACTIVE',now()-interval '2 minutes') RETURNING *`,[randomUUID(),users[0].id,destination.id]);
    await executeTransfer(db,config,users[0].id,'demo-seed-transfer-0001',{sourceAccountId:source.id,beneficiaryId:beneficiary.id,amount:'2500.00',reference:'Demo transfer'});
  });
}
