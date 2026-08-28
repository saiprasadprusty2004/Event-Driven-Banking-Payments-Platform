import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { parse, stringify } from 'lossless-json';
import { readConfig } from '../src/config.js';
import { money, decimal, jsonMoney, uuid, pagination, sha256 } from '../src/shared.js';
import { requestHash, transferCommand } from '../src/transfers.js';
import { credentials } from '../src/auth.js';
import { createRateLimiter } from '../src/rate-limiter.js';
import { transaction } from '../src/db.js';
import { flywayChecksum } from '../src/migrate.js';
import { createConsumerHandler, validateEvent } from '../src/events.js';

test('money preserves the full PostgreSQL NUMERIC(19,2) range', () => {
  assert.equal(money('99999999999999999.99'),9999999999999999999n);
  assert.equal(decimal(money('100.10')),'100.10');
  const input = parse('{"amount":99999999999999999.99}');
  assert.equal(money(input.amount),9999999999999999999n);
  assert.equal(stringify({amount:jsonMoney('99999999999999999.99')}),'{"amount":99999999999999999.99}');
});
test('money rejects negatives, missing values, fractions below a paisa and overflow', () => {
  for (const value of [undefined,null,true,{},'-1','0','1.001','100000000000000000.00','NaN','Infinity']) assert.throws(() => money(value));
  assert.equal(money('0',true),0n);
});
test('idempotency hashing remains compatible with Java canonical decimals', () => {
  const sourceAccountId = randomUUID(), beneficiaryId = randomUUID();
  const a = {sourceAccountId,beneficiaryId,amount:'1.00',reference:null};
  assert.equal(requestHash(a),sha256(`${sourceAccountId}|${beneficiaryId}|1|`));
  assert.equal(requestHash(a),requestHash({...a,amount:'1',reference:''}));
  assert.notEqual(requestHash(a),requestHash({...a,amount:'1.01'}));
  assert.notEqual(requestHash(a),requestHash({...a,reference:'Different'}));
});
test('transfer commands normalize UUIDs, validate references, and retain decimals', () => {
  const id = randomUUID();
  const command = transferCommand({sourceAccountId:id.toUpperCase(),beneficiaryId:id,amount:12.5});
  assert.equal(command.sourceAccountId,id);
  assert.equal(command.amount,'12.50');
  assert.throws(() => transferCommand({...command,reference:'a'.repeat(141)}));
  assert.throws(() => uuid('not-a-uuid'));
});
test('pagination rejects invalid client input', () => {
  assert.deepEqual(pagination({}),{page:0,size:20});
  for (const value of [{page:-1},{size:0},{size:101},{page:'1; DROP TABLE'},{size:['20','40']}]) assert.throws(() => pagination(value));
});
test('registration validates email and BCrypt byte limit', () => {
  assert.equal(credentials({email:'A@B.COM',password:'Customer@123',fullName:' Asha '},true).email,'a@b.com');
  assert.throws(() => credentials({email:'invalid',password:'Customer@123'},true));
  assert.throws(() => credentials({email:'a@b.com',password:'😀'.repeat(20),fullName:'A'},true));
});
test('config validates startup values and gates failure injection', () => {
  assert.equal(readConfig({}).processingMode,'async');
  assert.throws(() => readConfig({JWT_SECRET:'short'}));
  assert.throws(() => readConfig({PROCESSING_MODE:'bogus'}));
  assert.throws(() => readConfig({COOKIE_SECURE:'yes'}));
  assert.equal(readConfig({APP_FAILURE_INJECTION_EVERY_N:'1'}).failureEvery,0);
  assert.equal(readConfig({APP_PROFILE:'benchmark',APP_FAILURE_INJECTION_EVERY_N:'1'}).failureEvery,1);
  assert.equal(readConfig({DB_URL:'jdbc:postgresql://localhost/banking'}).databaseUrl,'postgresql://localhost/banking');
});
test('rate limiting distinguishes exhausted, fail-closed and fail-open paths', async () => {
  let count = 0;
  const redis = {isReady:true,eval:async (_script,options) => { assert.deepEqual(options.arguments,['60']); return ++count; }};
  const check = createRateLimiter(redis);
  await check('transfer','user',1,60,true);
  await assert.rejects(check('transfer','user',1,60,true),{status:429});
  redis.isReady = false;
  await assert.rejects(check('transfer','user',1,60,true),{status:503});
  await check('beneficiary','user',1,60,false);
});
test('transaction uses one checked-out connection and always releases', async () => {
  const calls = [];
  const client = {query:async sql => calls.push(sql),release:() => calls.push('RELEASE')};
  const pool = {connect:async () => client};
  assert.equal(await transaction(pool,async db => { assert.equal(db,client); return 7; }),7);
  assert.deepEqual(calls,['BEGIN','COMMIT','RELEASE']);
  calls.length = 0;
  await assert.rejects(transaction(pool,() => { throw new Error('rollback'); }));
  assert.deepEqual(calls,['BEGIN','ROLLBACK','RELEASE']);
});
test('Flyway CRC32 is line-ending insensitive and signed', () => {
  assert.equal(flywayChecksum('123456789'),-873187034);
  assert.equal(flywayChecksum('\uFEFFone\r\ntwo\r\n'),flywayChecksum('one\ntwo\n'));
});
const event = () => ({eventId:randomUUID(),eventType:'TRANSFER_COMPLETED',aggregateId:randomUUID(),userId:randomUUID(),correlationId:'test-key',occurredAt:new Date().toISOString(),schemaVersion:1,payload:'Transfer completed'});
test('Kafka envelope validation rejects incompatible versions', () => {
  assert.equal(validateEvent(event()).schemaVersion,1);
  assert.throws(() => validateEvent({...event(),schemaVersion:2}));
  assert.throws(() => validateEvent({...event(),userId:'invalid'}));
});
test('consumer retries three times then awaits DLT acknowledgment', async () => {
  let attempts = 0, heartbeats = 0;
  const sent = [];
  const pool = {connect:async () => ({query:async () => {},release:() => {}})};
  const producer = {send:async message => sent.push(message)};
  const handler = createConsumerHandler({pool,producer,config:{topic:'banking',failureEvery:0},project:async () => { attempts++; throw new Error('broken'); },wait:async () => {}});
  await handler({partition:0,message:{key:Buffer.from('key'),value:Buffer.from(JSON.stringify(event()))},heartbeat:async () => {heartbeats++;}});
  assert.equal(attempts,4); assert.equal(heartbeats,3);
  assert.equal(sent[0].topic,'banking.DLT');
  assert.equal(sent[0].messages[0].headers['exception-message'],'broken');
});
test('failed DLT publication propagates so the source offset is not acknowledged', async () => {
  const pool = {connect:async () => ({query:async () => {},release:() => {}})};
  const handler = createConsumerHandler({pool,producer:{send:async () => {throw new Error('broker down');}},config:{topic:'banking',failureEvery:1},wait:async () => {}});
  await assert.rejects(handler({partition:0,message:{value:Buffer.from(JSON.stringify(event()))},heartbeat:async () => {}}),/broker down/);
});
