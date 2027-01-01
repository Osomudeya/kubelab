/**
 * The lab app's one piece of real data: a request counter stored in Postgres.
 * It makes the database lesson visible. Requests fail while Postgres is down,
 * and the count carries on from where it stopped once the volume reattaches.
 */
const { Pool } = require('pg');
const logger = require('./middleware/logger');

let pool = null;
let tableReady = false;

function getPool() {
  if (!process.env.DATABASE_URL) return null;
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 3,
      connectionTimeoutMillis: 1500,
      query_timeout: 2000,
    });
    // Without this handler, Postgres closing an idle connection crashes the process.
    pool.on('error', (err) => logger.warn('Idle database connection lost', { error: err.message }));
  }
  return pool;
}

/** Returns the new total, or null if no database is configured. Throws if it is unreachable. */
async function recordRequest() {
  const db = getPool();
  if (!db) return null;
  if (!tableReady) {
    await db.query('CREATE TABLE IF NOT EXISTS lab_counter (id int PRIMARY KEY, hits bigint NOT NULL)');
    tableReady = true;
  }
  const { rows } = await db.query(
    `INSERT INTO lab_counter (id, hits) VALUES (1, 1)
     ON CONFLICT (id) DO UPDATE SET hits = lab_counter.hits + 1 RETURNING hits`
  );
  return Number(rows[0].hits);
}

const close = () => (pool ? pool.end().catch(() => {}) : Promise.resolve());

module.exports = { recordRequest, close };
