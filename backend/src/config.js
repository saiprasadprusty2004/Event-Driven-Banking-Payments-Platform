export function readConfig(env = process.env) {
  const integer = (name, fallback, min = 1) => {
    const value = Number(env[name] ?? fallback);
    if (!Number.isSafeInteger(value) || value < min) throw new Error(`Invalid ${name}`);
    return value;
  };
  const boolean = (name, fallback) => {
    const value = env[name] ?? String(fallback);
    if (!['true', 'false'].includes(value)) throw new Error(`Invalid ${name}`);
    return value === 'true';
  };
  const secret = env.JWT_SECRET ?? 'development-secret-must-be-at-least-32-characters';
  if (Buffer.byteLength(secret) < 32) throw new Error('JWT_SECRET must be at least 32 bytes');
  const processingMode = env.PROCESSING_MODE ?? 'async';
  if (!['sync', 'async'].includes(processingMode)) throw new Error('PROCESSING_MODE must be sync or async');
  return {
    port: integer('SERVER_PORT', 8080), secret, processingMode,
    databaseUrl: env.DATABASE_URL ?? (env.DB_URL?.replace(/^jdbc:/, '')),
    db: { host: env.POSTGRES_HOST ?? 'localhost', port: integer('POSTGRES_PORT', 5432),
      database: env.POSTGRES_DB ?? 'banking', user: env.POSTGRES_USER ?? 'banking', password: env.POSTGRES_PASSWORD ?? 'banking' },
    poolSize: integer('DB_POOL_SIZE', 20),
    redisUrl: env.REDIS_URL ?? `redis://${env.REDIS_HOST ?? 'localhost'}:${integer('REDIS_PORT', 6379)}`,
    brokers: (env.KAFKA_BOOTSTRAP_SERVERS ?? 'localhost:9092').split(',').map(x => x.trim()),
    topic: env.OUTBOX_TOPIC ?? 'banking.transaction-events.v1',
    groupId: env.KAFKA_GROUP_ID ?? 'banking-platform',
    dltGroupId: env.KAFKA_DLT_GROUP_ID ?? 'banking-dlt-monitor',
    outboxDelay: integer('OUTBOX_FIXED_DELAY_MS', 1000), maxAttempts: integer('OUTBOX_MAX_ATTEMPTS', 5),
    corsOrigin: env.APP_CORS_ALLOWED_ORIGIN ?? 'http://localhost:5173',
    secureCookie: boolean('COOKIE_SECURE', false), demoData: boolean('APP_DEMO_DATA', true),
    accessMinutes: integer('JWT_ACCESS_MINUTES', 15), refreshDays: integer('JWT_REFRESH_DAYS', 7),
    failureEvery: env.APP_PROFILE === 'benchmark' ? integer('APP_FAILURE_INJECTION_EVERY_N', 0, 0) : 0,
  };
}
