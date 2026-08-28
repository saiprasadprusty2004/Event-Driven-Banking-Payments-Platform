import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Kafka, logLevel } from 'kafkajs';
import { transaction, one } from './db.js';
import { notFound, uuid } from './shared.js';

export async function audit(db, actorId, eventType, aggregateId, details, correlationId) {
  await db.query(`INSERT INTO audit_events(id,actor_id,event_type,aggregate_type,aggregate_id,details,correlation_id,created_at)
    VALUES($1,$2,$3,'TRANSFER',$4,$5,$6,now())`, [randomUUID(),actorId,eventType,aggregateId,details,correlationId]);
}
export function envelope(row, userId = row.user_id) {
  return { eventId: row.id ?? row.event_id, eventType: row.event_type, aggregateId: row.aggregate_id,
    correlationId: row.correlation_id, occurredAt: row.occurred_at ?? row.created_at,
    schemaVersion: row.schema_version, userId, payload: row.payload };
}
export function validateEvent(event) {
  if (!event || event.schemaVersion !== 1 || !['TRANSFER_COMPLETED','TRANSFER_REJECTED'].includes(event.eventType)) throw new Error('Unsupported event envelope');
  for (const key of ['eventId','aggregateId','userId']) uuid(event[key], key);
  if (typeof event.correlationId !== 'string' || event.correlationId.length > 120 ||
    typeof event.payload !== 'string' || event.payload.length > 500 || !Number.isFinite(Date.parse(event.occurredAt))) throw new Error('Invalid event envelope');
  return event;
}
export async function projectEvent(db, event) {
  validateEvent({ ...event, occurredAt: new Date(event.occurredAt).toISOString() });
  // Claim first, atomically with the effects. Concurrent deliveries wait on the unique key.
  const claim = await db.query(`INSERT INTO processed_events(event_id,consumer_name,processed_at)
    VALUES($1,'notification-audit-projector',now()) ON CONFLICT DO NOTHING RETURNING event_id`, [event.eventId]);
  if (!claim.rowCount) return false;
  await db.query(`INSERT INTO notifications(id,user_id,event_id,title,message,created_at)
    VALUES($1,$2,$3,$4,$5,now()) ON CONFLICT(event_id,user_id) DO NOTHING`,
    [randomUUID(),event.userId,event.eventId,event.eventType === 'TRANSFER_COMPLETED' ? 'Transfer completed' : 'Transfer rejected',event.payload]);
  await audit(db,event.userId,'EVENT_PROJECTED',event.aggregateId,event.eventType,event.correlationId);
  return true;
}
export async function emit(db, transfer, config) {
  const completed = transfer.status === 'COMPLETED';
  const event = await one(db, `INSERT INTO outbox_events(id,event_type,aggregate_id,correlation_id,schema_version,payload,status,created_at)
    VALUES($1,$2,$3,$4,1,$5,'PENDING',now()) RETURNING *`, [randomUUID(),`TRANSFER_${transfer.status}`,transfer.id,transfer.idempotency_key,
    `Transfer of INR ${transfer.amount} ${completed ? 'completed successfully' : 'was rejected'}`]);
  if (config.processingMode === 'sync') {
    await projectEvent(db,envelope(event, transfer.user_id));
    await db.query("UPDATE outbox_events SET status='PUBLISHED',published_at=now() WHERE id=$1", [event.id]);
  }
}
export async function publishPending(pool, producer, config) {
  return transaction(pool, async db => {
    const events = (await db.query(`SELECT o.*,t.user_id FROM outbox_events o JOIN transfers t ON t.id=o.aggregate_id
      WHERE o.status='PENDING' ORDER BY o.created_at LIMIT 50 FOR UPDATE OF o SKIP LOCKED`)).rows;
    for (const event of events) {
      const attempts = event.attempts + 1;
      let errorMessage = null;
      try { await producer.send({ topic: config.topic, acks: -1, messages: [{ key: event.aggregate_id, value: JSON.stringify(envelope(event)) }] }); }
      catch (error) { errorMessage = String(error.message).slice(0,1000); }
      await db.query(`UPDATE outbox_events SET attempts=$2,last_attempt_at=now(),status=$3::varchar,last_error=$4,
        published_at=CASE WHEN $3::varchar='PUBLISHED' THEN now() ELSE published_at END WHERE id=$1`,
        [event.id,attempts,errorMessage === null ? 'PUBLISHED' : attempts >= config.maxAttempts ? 'FAILED' : 'PENDING',errorMessage]);
    }
    return events.length;
  });
}
export async function captureDeadLetter(pool, record) {
  const event = validateEvent(JSON.parse(record.message.value.toString()));
  const header = Object.entries(record.message.headers ?? {}).find(([name]) => name.toLowerCase().includes('exception') && name.toLowerCase().includes('message'))?.[1];
  const error = header?.toString().slice(0,1000) ?? 'Consumer retries exhausted';
  await pool.query(`INSERT INTO dead_letter_events(event_id,event_type,aggregate_id,correlation_id,occurred_at,schema_version,user_id,payload,
    dlt_topic,dlt_partition,dlt_offset,error_message,status,received_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'RECEIVED',now())
    ON CONFLICT(event_id) DO UPDATE SET dlt_topic=$9,dlt_partition=$10,dlt_offset=$11,error_message=$12,status='RECEIVED',received_at=now()`,
    [event.eventId,event.eventType,event.aggregateId,event.correlationId,event.occurredAt,event.schemaVersion,event.userId,event.payload,
      record.topic,record.partition,record.message.offset,error]);
}
export async function retryDeadLetter(pool, producer, config, id) {
  await transaction(pool, async db => {
    const row = await one(db, 'SELECT * FROM dead_letter_events WHERE event_id=$1 FOR UPDATE', [id]);
    if (!row) throw notFound('Dead-letter event not found');
    await producer.send({ topic: config.topic, acks: -1, messages: [{ key: row.aggregate_id, value: JSON.stringify(envelope(row)) }] });
    await db.query("UPDATE dead_letter_events SET status='RETRIED',retry_count=retry_count+1,retried_at=now() WHERE event_id=$1", [id]);
  });
}
export function createConsumerHandler({ pool, producer, config, project = projectEvent, wait = delay }) {
  let count = 0;
  return async record => {
    let failure;
    for (let attempt = 0; attempt < 4; attempt++) {
      try {
        const event = validateEvent(JSON.parse(record.message.value.toString()));
        if (config.failureEvery > 0 && ++count % config.failureEvery === 0) throw new Error('Injected benchmark consumer failure');
        await transaction(pool, db => project(db, event));
        return;
      } catch (error) { failure = error; }
      if (attempt < 3) { await record.heartbeat(); await wait(1000); }
    }
    // Await the broker acknowledgment before allowing the source offset to commit.
    await producer.send({ topic: `${config.topic}.DLT`, acks: -1, messages: [{
      key: record.message.key, value: record.message.value, partition: record.partition,
      headers: { ...record.message.headers, 'exception-message': String(failure.message).slice(0,1000) },
    }] });
  };
}
export function createEventRuntime(pool, config) {
  const kafka = new Kafka({ clientId: 'banking-platform', brokers: config.brokers, logLevel: logLevel.WARN,
    retry: { retries: 5 }, requestTimeout: 15000 });
  const producer = kafka.producer();
  const consumer = kafka.consumer({ groupId: config.groupId });
  const dltConsumer = kafka.consumer({ groupId: config.dltGroupId });
  let timer, active, stopped = false, producerReady = false, sourceReady = config.processingMode === 'sync', dltReady = false;
  for (const [client, setReady] of [[consumer, value => { sourceReady = value; }],[dltConsumer, value => { dltReady = value; }]]) {
    client.on(client.events.GROUP_JOIN, () => setReady(true));
    client.on(client.events.CRASH, () => setReady(false));
    client.on(client.events.DISCONNECT, () => setReady(false));
  }
  producer.on(producer.events.DISCONNECT, () => { producerReady = false; });
  const poll = async () => {
    try { await publishPending(pool,producer,config); }
    catch (error) { console.error('Outbox poll failed:', error.message); }
    finally { if (!stopped) timer = setTimeout(() => { active = poll(); }, config.outboxDelay); }
  };
  return {
    producer,
    get ready() { return producerReady && sourceReady && dltReady; },
    async start() {
      const admin = kafka.admin();
      try {
        await admin.connect();
        await admin.createTopics({ waitForLeaders: true, topics: [{ topic: config.topic, numPartitions: 1 }] });
        const metadata = await admin.fetchTopicMetadata({ topics: [config.topic] });
        const partitions = metadata.topics[0].partitions.length;
        await admin.createTopics({ waitForLeaders: true, topics: [{ topic: `${config.topic}.DLT`, numPartitions: partitions }] });
        const dlt = await admin.fetchTopicMetadata({ topics: [`${config.topic}.DLT`] });
        if (dlt.topics[0].partitions.length < partitions) await admin.createPartitions({ topicPartitions: [{ topic: `${config.topic}.DLT`, count: partitions }] });
      } finally { await admin.disconnect(); }
      await producer.connect(); producerReady = true;
      await dltConsumer.connect();
      await dltConsumer.subscribe({ topic: `${config.topic}.DLT`, fromBeginning: true });
      await dltConsumer.run({ eachMessage: record => captureDeadLetter(pool,record) });
      if (config.processingMode === 'async') {
        await consumer.connect();
        await consumer.subscribe({ topic: config.topic, fromBeginning: true });
        await consumer.run({ eachMessage: createConsumerHandler({ pool,producer,config }) });
        active = poll();
      }
    },
    async stop() {
      stopped = true; clearTimeout(timer);
      await active;
      await Promise.all([consumer.disconnect(), dltConsumer.disconnect()]);
      await producer.disconnect();
    },
  };
}
