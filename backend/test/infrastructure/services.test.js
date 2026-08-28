import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import pg from 'pg';
import { Kafka, logLevel } from 'kafkajs';
import { createClient } from 'redis';
import { readConfig } from '../../src/config.js';
import { migrate } from '../../src/migrate.js';
import { seedDemo } from '../../src/seed.js';
import { one } from '../../src/db.js';
import { createEventRuntime, retryDeadLetter } from '../../src/events.js';
import { createRateLimiter } from '../../src/rate-limiter.js';

async function eventually(check,timeout = 60000) {
  const end = Date.now()+timeout;
  while (Date.now()<end) { if (await check()) return; await delay(250); }
  assert.fail('Timed out waiting for infrastructure state');
}
test('real Kafka publishes outbox, captures exhausted retries, replays and deduplicates',{
  skip: !(process.env.TEST_DATABASE_URL && process.env.TEST_KAFKA_BROKERS) && 'Set TEST_DATABASE_URL and TEST_KAFKA_BROKERS',
  timeout:180000,
},async () => {
  const suffix = randomUUID().replaceAll('-','');
  const schema = `banking_kafka_test_${suffix}`;
  const config = {...readConfig({APP_DEMO_DATA:'true',PROCESSING_MODE:'async'}),topic:`banking-test-${suffix}`,
    groupId:`banking-test-${suffix}`,dltGroupId:`banking-dlt-test-${suffix}`,
    brokers:process.env.TEST_KAFKA_BROKERS.split(','),outboxDelay:100,failureEvery:1};
  const root = new pg.Pool({connectionString:process.env.TEST_DATABASE_URL});
  let pool,runtime;
  const admin = new Kafka({brokers:config.brokers,logLevel:logLevel.ERROR}).admin();
  try {
    await root.query(`CREATE SCHEMA ${schema}`);
    pool = new pg.Pool({connectionString:process.env.TEST_DATABASE_URL,options:`-c search_path=${schema}`});
    await migrate(pool); await seedDemo(pool,config);
    const event = await one(pool,'SELECT * FROM outbox_events');
    runtime = createEventRuntime(pool,config);
    await runtime.start();
    await eventually(async () => (await one(pool,'SELECT status FROM dead_letter_events WHERE event_id=$1',[event.id]))?.status === 'RECEIVED');
    assert.equal((await one(pool,'SELECT status FROM outbox_events WHERE id=$1',[event.id])).status,'PUBLISHED');
    assert.equal((await one(pool,'SELECT count(*) FROM notifications')).count,'0');
    await runtime.stop();
    runtime = createEventRuntime(pool,{...config,failureEvery:0});
    await runtime.start();
    await retryDeadLetter(pool,runtime.producer,config,event.id);
    await eventually(async () => (await one(pool,'SELECT count(*) FROM notifications WHERE event_id=$1',[event.id])).count === '1');
    await retryDeadLetter(pool,runtime.producer,config,event.id);
    await delay(2000);
    assert.equal((await one(pool,'SELECT count(*) FROM notifications WHERE event_id=$1',[event.id])).count,'1');
    assert.equal((await one(pool,"SELECT count(*) FROM audit_events WHERE event_type='EVENT_PROJECTED'")).count,'1');
  } finally {
    await runtime?.stop();
    await pool?.end();
    await root.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await root.end();
    try {
      await admin.connect();
      await admin.deleteTopics({topics:[config.topic,`${config.topic}.DLT`]});
    } finally { await admin.disconnect(); }
  }
});
test('real Redis applies atomic rate counters and expiry',{
  skip: !process.env.TEST_REDIS_URL && 'Set TEST_REDIS_URL',timeout:15000,
},async () => {
  const redis = createClient({url:process.env.TEST_REDIS_URL,disableOfflineQueue:true,socket:{reconnectStrategy:false}});
  redis.on('error',() => {});
  const bucket = `banking-test-${randomUUID()}`, key = `rate:${bucket}:user`;
  try {
    await redis.connect();
    const limit = createRateLimiter(redis);
    await Promise.all(Array.from({length:10},() => limit(bucket,'user',10,60,true)));
    await assert.rejects(limit(bucket,'user',10,60,true),{status:429});
    const ttl = await redis.ttl(key);
    assert.ok(ttl>0 && ttl<=60);
  } finally {
    if (redis.isReady) await redis.del(key);
    if (redis.isOpen) redis.destroy();
  }
});
