import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { createAuth } from './auth.js';
import { createPool, pgDb, ping } from './db/pool.js';
import { envSchema, loadEnv } from './env.js';

const env = loadEnv(envSchema);
const pool = createPool(env.DATABASE_URL);
const app = createApp({ auth: createAuth(env, pool), pingDb: () => ping(pool), db: pgDb(pool), env });

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) => {
  console.log(`API listening on port ${port}`);
});

// As PID 1 in a container, Node ignores these signals unless handled.
for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => void pool.end().then(() => process.exit(0)));
    setTimeout(() => process.exit(0), 5_000).unref();
  });
}
