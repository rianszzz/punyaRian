import { readdir, readFile } from 'node:fs/promises';

import { envSchema, loadEnv } from '../env.js';
import { createPool } from './pool.js';

const directory = new URL('../../migrations/', import.meta.url);
const FILE_NAME = /^\d{3}_\w+\.sql$/;

/** Sorted. Throws on a misnamed .sql file, which would otherwise never be applied. */
async function migrationFiles() {
  const files = (await readdir(directory)).filter((name) => name.toLowerCase().endsWith('.sql'));
  const misnamed = files.filter((name) => !FILE_NAME.test(name));
  if (misnamed.length) throw new Error(`not named like 001_name.sql: ${misnamed.join(', ')}`);
  return files.sort();
}

/** The advisory lock makes concurrent migrate runs wait for each other. */
async function locked(client, work) {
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

async function migrate(client, files) {
  await locked(client, async () => {
    await client.query('create schema if not exists breathsafe');
    await client.query(
      'create table if not exists breathsafe.schema_migrations (name text primary key, applied_at timestamptz not null default now())',
    );
    await client.query('alter table breathsafe.schema_migrations enable row level security');
  });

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
  const files = await migrationFiles(); // before connecting, so a bad name changes nothing
  const client = await pool.connect();
  try {
    await migrate(client, files);
  } finally {
    client.release();
  }
} catch (error) {
  // Operator-run script against our own SQL files: the message is needed to fix the problem.
  console.error('Migration failed:', error.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
