import { readdir, readFile } from 'node:fs/promises';
import type pg from 'pg';
import { envSchema, loadEnv } from '../env.js';
import { createPool } from './pool.js';

// Resolves to backend/migrations from both src/db and dist/db.
const directory = new URL('../../migrations/', import.meta.url);

/** Runs `work` in a transaction. The lock makes concurrent migrate runs wait for each other. */
async function locked(client: pg.PoolClient, work: () => Promise<void>) {
  await client.query('begin');
  try {
    await client.query("select pg_advisory_xact_lock(hashtext('breathsafe.migrate'))");
    await work();
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  }
}

async function migrate(client: pg.PoolClient) {
  await locked(client, async () => {
    await client.query('create schema if not exists breathsafe');
    await client.query(
      'create table if not exists breathsafe.schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    await client.query('alter table breathsafe.schema_migrations enable row level security');
  });

  const files = (await readdir(directory)).filter((name) => /^\d{3}_\w+\.sql$/.test(name)).sort();
  for (const name of files) {
    const sql = await readFile(new URL(name, directory), 'utf8');
    await locked(client, async () => {
      const done = await client.query('select 1 from breathsafe.schema_migrations where name = $1', [name]);
      if (done.rowCount) return console.log(`skip  ${name}`);
      await client.query(sql);
      await client.query('insert into breathsafe.schema_migrations (name) values ($1)', [name]);
      console.log(`apply ${name}`);
    });
  }
}

const { DATABASE_URL } = loadEnv(envSchema.pick({ DATABASE_URL: true }));
const pool = createPool(DATABASE_URL);
try {
  const client = await pool.connect();
  try {
    await migrate(client);
  } finally {
    client.release();
  }
} catch (error) {
  // Operator-run script against our own SQL files: the message is needed to fix the problem.
  console.error('Migration failed:', (error as Error).message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
