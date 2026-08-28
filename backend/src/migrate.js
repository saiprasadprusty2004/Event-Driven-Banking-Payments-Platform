import { readFile, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readConfig } from './config.js';
import { createPool, transaction, one } from './db.js';
import { sha256 } from './shared.js';

// Flyway checksums are CRC32 over UTF-8 lines with line endings omitted.
export function flywayChecksum(sql) {
  let crc = 0xffffffff;
  for (const byte of Buffer.from(sql.replace(/^\uFEFF/, '').replace(/\r\n|\n|\r/g, ''))) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) | 0;
}

export async function migrate(pool) {
  const directory = new URL('../migrations/', import.meta.url);
  const files = (await readdir(directory)).filter(f => /^V\d+__.*\.sql$/.test(f)).sort((a,b) => Number(a.match(/^V(\d+)/)[1]) - Number(b.match(/^V(\d+)/)[1]));
  await transaction(pool, async db => {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('banking-schema-migrations'))");
    const existing = await one(db, "SELECT to_regclass('app_users') AS users, to_regclass('flyway_schema_history') AS flyway, to_regclass('node_schema_migrations') AS node");
    if (existing.users && !existing.flyway && !existing.node) throw new Error('Existing schema has no migration history; refusing an unsafe baseline');
    await db.query(`CREATE TABLE IF NOT EXISTS node_schema_migrations (
      version INTEGER PRIMARY KEY, script TEXT NOT NULL, checksum TEXT NOT NULL,
      adopted_from_flyway BOOLEAN NOT NULL DEFAULT false, installed_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const history = existing.flyway ? (await db.query('SELECT version, script, checksum, success FROM flyway_schema_history WHERE version IS NOT NULL')).rows : [];
    for (const script of files) {
      const version = Number(script.match(/^V(\d+)/)[1]);
      const sql = await readFile(new URL(script, directory), 'utf8');
      const checksum = sha256(sql.replace(/\r\n/g, '\n'));
      const installed = await one(db, 'SELECT * FROM node_schema_migrations WHERE version=$1', [version]);
      if (installed) {
        if (installed.checksum !== checksum || installed.script !== script) throw new Error(`Migration ${script} was modified after installation`);
        continue;
      }
      const legacy = history.find(row => row.version === String(version));
      if (legacy) {
        if (!legacy.success || legacy.script !== script || legacy.checksum !== flywayChecksum(sql))
          throw new Error(`Flyway migration ${script} does not match; restore the original schema/migration before upgrading`);
      } else await db.query(sql);
      await db.query('INSERT INTO node_schema_migrations(version,script,checksum,adopted_from_flyway) VALUES($1,$2,$3,$4)', [version, script, checksum, Boolean(legacy)]);
    }
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const pool = createPool(readConfig());
  try { await migrate(pool); console.log('PostgreSQL migrations complete'); }
  finally { await pool.end(); }
}
