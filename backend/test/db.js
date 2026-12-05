// The production pgDb and pool settings over an in-process Postgres (PGlite, dev only).
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { pgDb, poolConfig } from '../src/db/pool.js';

export async function testDatabase(databaseUrl) {
  const pg = new PGlite();
  const migrations = new URL('../migrations/', import.meta.url);
  for (const name of readdirSync(migrations).sort()) {
    if (name.endsWith('.sql')) await pg.exec(readFileSync(new URL(name, migrations), 'utf8'));
  }
  // The migrations leave search_path set. Production connections only get it from onConnect.
  await pg.exec('reset search_path');
  await poolConfig(databaseUrl).onConnect(pg);

  // One list per checked-out connection: its statements, then 'release'.
  const connections = [];
  const pool = {
    query: (sql, params) => pg.query(sql, params),
    async connect() {
      const statements = [];
      connections.push(statements);
      return {
        query(sql, params) {
          statements.push(sql);
          return pg.query(sql, params);
        },
        release: () => statements.push('release'),
      };
    },
  };
  // PGlite is a single session, so a missing commit or rollback only shows up here.
  return { pg, db: pgDb(pool), connections };
}
