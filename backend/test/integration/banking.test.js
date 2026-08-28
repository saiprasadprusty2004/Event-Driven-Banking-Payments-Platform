import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { parse } from 'lossless-json';
import { readConfig } from '../../src/config.js';
import { migrate, flywayChecksum } from '../../src/migrate.js';
import { transaction, one } from '../../src/db.js';
import { createApp } from '../../src/app.js';
import { createAuth } from '../../src/auth.js';
import { createTransfers } from '../../src/transfers.js';
import { publishPending, envelope, projectEvent, captureDeadLetter, retryDeadLetter, createConsumerHandler } from '../../src/events.js';
import { seedDemo } from '../../src/seed.js';
import { createBanking } from '../../src/banking.js';
import { updateRule } from '../../src/fraud.js';

const url = process.env.TEST_DATABASE_URL;
const integration = (name,fn) => test(name,{skip:!url && 'Set TEST_DATABASE_URL to run against PostgreSQL'},fn);
const schema = `banking_test_${randomUUID().replaceAll('-','')}`;
const config = readConfig({PROCESSING_MODE:'sync',APP_DEMO_DATA:'false'});
let adminPool,pool,app,auth,transfers,banking;
const sent = [];
const producer = {send:async message => { sent.push(message); return []; }};
before(async () => {
  if (!url) return;
  adminPool = new pg.Pool({connectionString:url});
  await adminPool.query(`CREATE SCHEMA ${schema}`);
  pool = new pg.Pool({connectionString:url,max:25,options:`-c search_path=${schema} -c timezone=UTC`});
  await migrate(pool);
  auth = createAuth(pool,config); transfers = createTransfers(pool,config); banking = createBanking(pool);
  app = createApp({pool,config,redis:{isReady:true},events:{ready:true,producer},limiter:async () => {},logger:{error:() => {}}});
});
after(async () => {
  if (!url) return;
  await pool?.end();
  // Only the unique schema created above is removed; never drop a supplied database.
  await adminPool.query(`DROP SCHEMA ${schema} CASCADE`);
  await adminPool.end();
});
async function fixture(balance = '100.00') {
  const sender = await auth.register({email:`sender-${randomUUID()}@test.local`,password:'Customer@123',fullName:'Sender'});
  const recipient = await auth.register({email:`recipient-${randomUUID()}@test.local`,password:'Customer@123',fullName:'Recipient'});
  const source = await one(pool,'SELECT * FROM bank_accounts WHERE user_id=$1',[sender.user.id]);
  const destination = await one(pool,'SELECT * FROM bank_accounts WHERE user_id=$1',[recipient.user.id]);
  await pool.query('UPDATE bank_accounts SET balance=$1 WHERE id=$2',[balance,source.id]);
  const beneficiary = await banking.createBeneficiary(sender.user.id,destination.account_number,'Recipient');
  await pool.query("UPDATE beneficiaries SET created_at=now()-interval '1 day' WHERE id=$1",[beneficiary.id]);
  await pool.query('UPDATE fraud_rules SET enabled=false');
  return {sender,recipient,source,destination,beneficiary,command:{sourceAccountId:source.id,beneficiaryId:beneficiary.id,amount:'1.00',reference:'Test transfer'}};
}
const bearer = user => ({Authorization:`Bearer ${user.accessToken}`});

integration('migrations install all four original migrations, are repeatable, and keep triggers',async () => {
  await migrate(pool);
  assert.equal((await one(pool,'SELECT count(*) FROM node_schema_migrations')).count,'4');
  const result = await pool.query("SELECT tgname FROM pg_trigger WHERE tgrelid='ledger_entries'::regclass AND NOT tgisinternal");
  assert.equal(result.rows.length,2);
});
integration('existing Flyway data and checksums are adopted without recreating tables',async () => {
  const legacySchema = `${schema}_legacy`;
  await adminPool.query(`CREATE SCHEMA ${legacySchema}`);
  const legacy = new pg.Pool({connectionString:url,options:`-c search_path=${legacySchema}`});
  try {
    await legacy.query('CREATE TABLE flyway_schema_history(version VARCHAR(50),script TEXT,checksum INTEGER,success BOOLEAN)');
    const dir = new URL('../../migrations/',import.meta.url);
    for (const file of (await readdir(dir)).sort()) {
      const sql = await readFile(new URL(file,dir),'utf8');
      await legacy.query(sql);
      await legacy.query('INSERT INTO flyway_schema_history VALUES($1,$2,$3,true)',[file.match(/^V(\d+)/)[1],file,flywayChecksum(sql)]);
    }
    await migrate(legacy);
    assert.equal((await one(legacy,'SELECT count(*) FROM node_schema_migrations WHERE adopted_from_flyway')).count,'4');
    assert.equal((await one(legacy,'SELECT count(*) FROM fraud_rules')).count,'4');
    await legacy.query("UPDATE node_schema_migrations SET checksum='tampered' WHERE version=1");
    await assert.rejects(migrate(legacy),/modified after installation/);
  } finally { await legacy.end(); await adminPool.query(`DROP SCHEMA ${legacySchema} CASCADE`); }
});
integration('registration, BCrypt login, numeric accounts and JWT role protection match the API',async () => {
  const email = `http-${randomUUID()}@test.local`;
  const signup = await request(app).post('/api/v1/auth/register').send({email,password:'Customer@123',fullName:'HTTP Customer'}).expect(200);
  assert.equal(signup.body.user.role,'CUSTOMER');
  assert.match(signup.headers['set-cookie'][0],/HttpOnly.*SameSite=Strict/);
  const accounts = await request(app).get('/api/v1/accounts').set(bearer(signup.body)).expect(200);
  assert.equal(accounts.body[0].balance,0);
  assert.equal(accounts.body[0].currency,'INR');
  await request(app).post('/api/v1/auth/login').send({email:email.toUpperCase(),password:'Customer@123'}).expect(200);
  await request(app).post('/api/v1/auth/login').send({email,password:'wrong'}).expect(401);
  await request(app).post('/api/v1/auth/register').send({email,password:'Customer@123',fullName:'Again'}).expect(409);
  await request(app).get('/api/v1/admin/summary').set(bearer(signup.body)).expect(403);
  await request(app).get('/api/v1/auth/me').set(bearer(signup.body)).expect(200);
});
integration('refresh tokens rotate once under concurrency and logout revokes them',async () => {
  const user = await auth.register({email:`refresh-${randomUUID()}@test.local`,password:'Customer@123',fullName:'Refresh'});
  const results = await Promise.allSettled([auth.refresh(user.refreshToken),auth.refresh(user.refreshToken)]);
  assert.equal(results.filter(r => r.status==='fulfilled').length,1);
  const rotated = results.find(r => r.status==='fulfilled').value;
  await auth.logout(rotated.refreshToken);
  await assert.rejects(auth.refresh(rotated.refreshToken),{status:401});
  const stored = await one(pool,'SELECT token_hash FROM refresh_tokens WHERE user_id=$1',[user.user.id]);
  assert.notEqual(stored.token_hash,user.refreshToken);
});
integration('legacy Spring HMAC access tokens and BCrypt hashes remain usable',async () => {
  const user = await auth.register({email:`legacy-${randomUUID()}@test.local`,password:'Customer@123',fullName:'Legacy'});
  for (const algorithm of ['HS256','HS384','HS512']) {
    const token = jwt.sign({email:user.user.email,role:'CUSTOMER'},config.secret,{subject:user.user.id,algorithm,expiresIn:'15m'});
    await request(app).get('/api/v1/auth/me').set('Authorization',`Bearer ${token}`).expect(200);
  }
  await pool.query("UPDATE app_users SET password_hash=replace(password_hash,'$2b$','$2a$') WHERE id=$1",[user.user.id]);
  await auth.login({email:user.user.email,password:'Customer@123'});
  await pool.query('UPDATE app_users SET enabled=false WHERE id=$1',[user.user.id]);
  await assert.rejects(auth.refresh(user.refreshToken),{status:401});
});
integration('50 concurrent transfers conserve funds and create balanced immutable postings',async () => {
  const f = await fixture();
  const results = await Promise.all(Array.from({length:50},(_,i) => transfers.execute(f.sender.user.id,`concurrent-${i}`,f.command)));
  assert.ok(results.every(t => t.status==='COMPLETED'));
  assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.source.id])).balance,'50.00');
  assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.destination.id])).balance,'50.00');
  const rows = await pool.query(`SELECT l.transfer_id,count(*),sum(CASE WHEN direction='DEBIT' THEN -l.amount ELSE l.amount END) AS net
    FROM ledger_entries l JOIN transfers t ON t.id=l.transfer_id WHERE t.user_id=$1 GROUP BY l.transfer_id`,[f.sender.user.id]);
  assert.equal(rows.rows.length,50);
  assert.ok(rows.rows.every(r => r.count==='2' && r.net==='0.00'));
  await assert.rejects(pool.query('UPDATE ledger_entries SET amount=2 WHERE transfer_id=$1',[results[0].id]),/immutable/);
  await assert.rejects(pool.query('DELETE FROM ledger_entries WHERE transfer_id=$1',[results[0].id]),/immutable/);
  await assert.rejects(pool.query(`INSERT INTO ledger_entries(id,transfer_id,account_id,direction,amount,currency,created_at)
    VALUES($1,$2,$3,'CREDIT',1,'INR',now())`,[randomUUID(),results[0].id,f.source.id]),/exactly two balanced/);
});
integration('concurrent duplicates post once and changed payloads return 409',async () => {
  const f = await fixture();
  const results = await Promise.all(Array.from({length:20},() => transfers.execute(f.sender.user.id,'same-key-0001',f.command)));
  assert.equal(new Set(results.map(t => t.id)).size,1);
  assert.equal(results.filter(t => t.idempotentReplay===false).length,1);
  assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.source.id])).balance,'99.00');
  await assert.rejects(transfers.execute(f.sender.user.id,'same-key-0001',{...f.command,amount:'2.00'}),{status:409,code:'IDEMPOTENCY_KEY_REUSED'});
});
integration('opposing account transfers do not deadlock',async () => {
  const f = await fixture();
  await pool.query('UPDATE bank_accounts SET balance=100 WHERE id=$1',[f.destination.id]);
  const reverse = await banking.createBeneficiary(f.recipient.user.id,f.source.account_number,'Sender');
  await Promise.all(Array.from({length:20},(_,i) => i % 2 === 0
    ? transfers.execute(f.sender.user.id,`opposing-${i}`,f.command)
    : transfers.execute(f.recipient.user.id,`opposing-${i}`,{sourceAccountId:f.destination.id,beneficiaryId:reverse.id,amount:'1.00'})));
  const balances = (await pool.query('SELECT balance FROM bank_accounts WHERE id=ANY($1::uuid[])',[[f.source.id,f.destination.id]])).rows;
  assert.ok(balances.every(r => r.balance==='100.00'));
});
integration('insufficient funds and overdraw contention roll back without partial records',async () => {
  const f = await fixture('1.00');
  const results = await Promise.allSettled(Array.from({length:5},(_,i) => transfers.execute(f.sender.user.id,`overdraw-${i}`,f.command)));
  assert.equal(results.filter(r => r.status==='fulfilled').length,1);
  assert.ok(results.filter(r => r.status==='rejected').every(r => r.reason.code==='INSUFFICIENT_FUNDS'));
  assert.equal((await one(pool,'SELECT count(*) FROM transfers WHERE user_id=$1',[f.sender.user.id])).count,'1');
});
integration('database constraint failures roll back balances, transfer, audit and outbox',async () => {
  const f = await fixture();
  await pool.query(`CREATE FUNCTION reject_test_outbox() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'injected outbox failure'; END $$`);
  await pool.query('CREATE TRIGGER reject_test_outbox BEFORE INSERT ON outbox_events FOR EACH ROW EXECUTE FUNCTION reject_test_outbox()');
  try {
    await assert.rejects(transfers.execute(f.sender.user.id,'rollback-test',f.command),/injected outbox failure/);
    assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.source.id])).balance,'100.00');
    assert.equal((await one(pool,'SELECT count(*) FROM transfers WHERE user_id=$1',[f.sender.user.id])).count,'0');
  } finally { await pool.query('DROP TRIGGER reject_test_outbox ON outbox_events'); await pool.query('DROP FUNCTION reject_test_outbox()'); }
});
integration('all four fraud rules produce durable rejections with no ledger postings',async () => {
  for (const type of ['MAX_AMOUNT','VELOCITY_COUNT','DAILY_TOTAL','MIN_BENEFICIARY_AGE_MINUTES']) {
    const f = await fixture();
    const threshold = type==='MIN_BENEFICIARY_AGE_MINUTES' ? '10000.00':'0.00';
    await updateRule(pool,type,{enabled:true,threshold,windowMinutes:type==='VELOCITY_COUNT'?10:null});
    const result = await transfers.execute(f.sender.user.id,`fraud-${type}`,f.command);
    assert.equal(result.status,'REJECTED');
    assert.match(result.rejectionReason,new RegExp(type));
    assert.equal((await one(pool,'SELECT count(*) FROM ledger_entries WHERE transfer_id=$1',[result.id])).count,'0');
    assert.equal((await one(pool,'SELECT decision FROM fraud_decisions WHERE transfer_id=$1',[result.id])).decision,'REJECT');
    assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.source.id])).balance,'100.00');
  }
});
integration('ownership, validation, beneficiary rename/delete, history and notification APIs work',async () => {
  const f = await fixture();
  const created = await request(app).post('/api/v1/transfers').set(bearer(f.sender)).set('Idempotency-Key','http-transfer-key').send(f.command).expect(200);
  assert.equal(created.body.amount,1);
  await request(app).get(`/api/v1/transfers/${created.body.id}`).set(bearer(f.recipient)).expect(404);
  await request(app).post('/api/v1/transfers').set(bearer(f.sender)).send(f.command).expect(400);
  await request(app).get('/api/v1/transfers?size=0').set(bearer(f.sender)).expect(400);
  await request(app).get('/api/v1/transfers').set(bearer(f.sender)).expect(200).then(r => assert.equal(r.body.totalElements,1));
  const notifications = await request(app).get('/api/v1/notifications').set(bearer(f.sender)).expect(200);
  const id = notifications.body[0].id;
  await request(app).patch(`/api/v1/notifications/${id}/read`).set(bearer(f.recipient)).expect(403);
  await request(app).patch(`/api/v1/notifications/${id}/read`).set(bearer(f.sender)).expect(204);
  await request(app).put(`/api/v1/beneficiaries/${f.beneficiary.id}`).set(bearer(f.recipient)).send({nickname:'Stolen'}).expect(404);
  await request(app).put(`/api/v1/beneficiaries/${f.beneficiary.id}`).set(bearer(f.sender)).send({nickname:'Renamed'}).expect(200);
  await request(app).delete(`/api/v1/beneficiaries/${f.beneficiary.id}`).set(bearer(f.sender)).expect(204);
  await assert.rejects(transfers.execute(f.sender.user.id,'deleted-beneficiary',f.command),{status:404});
  // A replay still resolves even when its original beneficiary was deleted.
  await request(app).post('/api/v1/transfers').set(bearer(f.sender)).set('Idempotency-Key','http-transfer-key').send(f.command).expect(200).then(r => assert.equal(r.body.idempotentReplay,true));
});
integration('large JSON monetary values survive Express parsing and database round trips',async () => {
  const f = await fixture('99999999999999999.99');
  const payload = `{"sourceAccountId":"${f.source.id}","beneficiaryId":"${f.beneficiary.id}","amount":99999999999999999.99}`;
  const response = await request(app).post('/api/v1/transfers').set(bearer(f.sender)).set('Idempotency-Key','large-precise-value').type('json').send(payload).expect(200);
  assert.equal(parse(response.text).amount.value,'99999999999999999.99');
  assert.equal((await one(pool,'SELECT balance FROM bank_accounts WHERE id=$1',[f.destination.id])).balance,'99999999999999999.99');
});
integration('outbox publication, retry exhaustion, DLT capture/replay and projection are durable',async () => {
  const f = await fixture();
  const asyncConfig = {...config,processingMode:'async',topic:'banking.transaction-events.v1',maxAttempts:2};
  const asyncTransfers = createTransfers(pool,asyncConfig);
  const transfer = await asyncTransfers.execute(f.sender.user.id,'async-transfer-key',f.command);
  const outbox = await one(pool,'SELECT * FROM outbox_events WHERE aggregate_id=$1',[transfer.id]);
  assert.equal(outbox.status,'PENDING');
  const broken = {send:async () => {throw new Error('Kafka unavailable');}};
  await publishPending(pool,broken,asyncConfig); await publishPending(pool,broken,asyncConfig);
  assert.equal((await one(pool,'SELECT status FROM outbox_events WHERE id=$1',[outbox.id])).status,'FAILED');
  await pool.query("UPDATE outbox_events SET status='PENDING',attempts=0 WHERE id=$1",[outbox.id]);
  await publishPending(pool,producer,asyncConfig);
  assert.equal((await one(pool,'SELECT status FROM outbox_events WHERE id=$1',[outbox.id])).status,'PUBLISHED');
  const event = envelope(outbox,f.sender.user.id);
  const record = {topic:`${asyncConfig.topic}.DLT`,partition:0,message:{offset:'4',value:Buffer.from(JSON.stringify(event)),headers:{'exception-message':Buffer.from('injected')}}};
  await captureDeadLetter(pool,record);
  await retryDeadLetter(pool,producer,asyncConfig,event.eventId);
  assert.equal((await one(pool,'SELECT status FROM dead_letter_events WHERE event_id=$1',[event.eventId])).status,'RETRIED');
  await Promise.all(Array.from({length:10},() => transaction(pool,db => projectEvent(db,event))));
  assert.equal((await one(pool,'SELECT count(*) FROM notifications WHERE event_id=$1',[event.eventId])).count,'1');
  assert.equal((await one(pool,"SELECT count(*) FROM audit_events WHERE aggregate_id=$1 AND event_type='EVENT_PROJECTED'",[transfer.id])).count,'1');
  const handler = createConsumerHandler({pool,producer,config:{...asyncConfig,failureEvery:0}});
  await handler({...record,heartbeat:async () => {}});
});
integration('administrator endpoints include fraud settings and event replay actions',async () => {
  const f = await fixture();
  await pool.query("UPDATE app_users SET role='ADMIN' WHERE id=$1",[f.sender.user.id]);
  for (const path of ['fraud-rules','fraud-decisions','audit-events','outbox','dead-letters','summary']) await request(app).get(`/api/v1/admin/${path}`).set(bearer(f.sender)).expect(200);
  await request(app).put('/api/v1/admin/fraud-rules/MAX_AMOUNT').set(bearer(f.sender)).send({enabled:true,threshold:100,windowMinutes:null}).expect(200);
  await request(app).put('/api/v1/admin/fraud-rules/VELOCITY_COUNT').set(bearer(f.sender)).send({enabled:true,threshold:5}).expect(400);
  await request(app).post(`/api/v1/admin/outbox/${randomUUID()}/retry`).set(bearer(f.sender)).expect(404);
  await request(app).get('/api/v1/admin/outbox?page=-1').set(bearer(f.sender)).expect(400);
});
integration('demo seeding keeps the original accounts, balances and history and runs only once',async () => {
  const seedSchema = `${schema}_seed`;
  await adminPool.query(`CREATE SCHEMA ${seedSchema}`);
  const seedPool = new pg.Pool({connectionString:url,options:`-c search_path=${seedSchema}`});
  try {
    await migrate(seedPool);
    await seedDemo(seedPool,{...config,demoData:true});
    await seedDemo(seedPool,{...config,demoData:true});
    assert.equal((await one(seedPool,'SELECT count(*) FROM app_users')).count,'3');
    assert.equal((await one(seedPool,'SELECT count(*) FROM transfers')).count,'1');
    const accounts = (await seedPool.query('SELECT balance FROM bank_accounts ORDER BY balance DESC')).rows;
    assert.deepEqual(accounts.map(r => r.balance),['247500.00','52500.00']);
    assert.equal((await one(seedPool,"SELECT threshold_value FROM fraud_rules WHERE rule_type='MIN_BENEFICIARY_AGE_MINUTES'")).threshold_value,'1.00');
  } finally { await seedPool.end(); await adminPool.query(`DROP SCHEMA ${seedSchema} CASCADE`); }
});
