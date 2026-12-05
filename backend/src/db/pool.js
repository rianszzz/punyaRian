import { readFileSync } from 'node:fs';
import pg from 'pg';
import { isLocalHost } from '../env.js';
import { safeError } from '../errors.js';

/**
 * TLS is on and verified for every non-local host. Two standard URL parameters are honoured:
 * `sslrootcert=<file>` (private CA) and `sslmode=no-verify` (explicit opt-out of verification).
 */
export function poolConfig(databaseUrl) {
  const url = new URL(databaseUrl);
  const mode = url.searchParams.get('sslmode');
  const rootCert = url.searchParams.get('sslrootcert');
  // pg lets URL parameters override the `ssl` option below, so strip them.
  for (const key of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    url.searchParams.delete(key);
  }
  return {
    connectionString: url.toString(),
    ssl: isLocalHost(url.hostname)
      ? false
      : { rejectUnauthorized: mode !== 'no-verify', ...(rootCert && { ca: readFileSync(rootCert, 'utf8') }) },
    max: 5,
    connectionTimeoutMillis: 5_000,
    query_timeout: 10_000,
    // Awaited by the pool before the client is handed out.
    onConnect: (client) => client.query('set search_path to breathsafe'),
  };
}

export function createPool(databaseUrl) {
  const pool = new pg.Pool(poolConfig(databaseUrl));
  // Without a listener, an error on an idle client crashes the process.
  pool.on('error', (error) => console.error('[db] idle client error:', safeError(error)));
  return pool;
}

/**
 * @typedef {(sql: string, params?: unknown[]) => Promise<any[]>} Query Resolves to the rows.
 * @typedef {{ query: Query, transaction: <T>(work: (query: Query) => Promise<T>) => Promise<T> }} Db
 */

/** @returns {Db} */
export function pgDb(pool) {
  const on = (target) => async (sql, params) => (await target.query(sql, params)).rows;
  return {
    query: on(pool),
    async transaction(work) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query('begin');
        const result = await work(on(client));
        await client.query('commit');
        return result;
      } catch (error) {
        await client.query('rollback').catch(() => (broken = true));
        throw error;
      } finally {
        client.release(broken); // a connection that cannot roll back is discarded
      }
    },
  };
}
