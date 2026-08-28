import { createClient } from 'redis';
import { readConfig } from './config.js';
import { createPool } from './db.js';
import { migrate } from './migrate.js';
import { seedDemo } from './seed.js';
import { createEventRuntime } from './events.js';
import { createApp } from './app.js';

const config = readConfig();
const pool = createPool(config);
const redis = createClient({url:config.redisUrl,disableOfflineQueue:true,socket:{connectTimeout:5000}});
redis.on('error',error => console.error('Redis connection error:',error.message));
const events = createEventRuntime(pool,config);
let server, shuttingDown = false;
async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  const deadline = setTimeout(() => process.exit(1),30000);
  deadline.unref();
  if (server) await new Promise(resolve => server.close(resolve));
  await events.stop().catch(error => console.error('Kafka shutdown error:',error.message));
  if (redis.isOpen) redis.destroy();
  await pool.end();
  clearTimeout(deadline);
  process.exitCode = code;
}
try {
  await migrate(pool);
  await seedDemo(pool,config);
  await redis.connect();
  await events.start();
  const app = createApp({pool,redis,events,config});
  await new Promise((resolve,reject) => { server = app.listen(config.port,resolve); server.once('error',reject); });
  console.log(`Banking Express API listening on ${config.port} (${config.processingMode})`);
} catch (error) {
  console.error('Startup failed:',error.message);
  await shutdown(1);
}
process.on('SIGINT',() => shutdown());
process.on('SIGTERM',() => shutdown());
