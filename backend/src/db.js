import pg from 'pg';

export function createPool(config) {
  // Leave NUMERIC and BIGINT as strings: money must never use floating point in the domain.
  const pool = new pg.Pool({ ...config.db, connectionString: config.databaseUrl,
    max: config.poolSize, connectionTimeoutMillis: 5000, idleTimeoutMillis: 30000,
    options: '-c timezone=UTC' });
  pool.on('error', error => console.error('Idle PostgreSQL connection error', error.message));
  return pool;
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const value = await work(client);
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally { client.release(); }
}

export async function one(db, sql, values = []) {
  return (await db.query(sql, values)).rows[0];
}
