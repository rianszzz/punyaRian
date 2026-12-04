import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import { trustedOrigins, type Auth } from './auth.js';
import type { Db } from './db/pool.js';
import type { Env } from './env.js';
import { errorBody, safeError } from './errors.js';
import { basecampRoutes } from './routes/basecamps.js';
import { contributionRoutes } from './routes/contributions.js';
import { csrf } from './routes/guards.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';

export const MAX_BODY_BYTES = 64 * 1024;

type Deps = {
  auth: Auth;
  pingDb: () => Promise<unknown>;
  db: Db;
  env: Pick<Env, 'APP_URL' | 'CONTRIB_SECRET'>;
};

export function createApp({ auth, pingDb, db, env }: Deps) {
  const app = new Hono();

  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorBody('payload_too_large', 'Request body exceeds 64 KB'), 413),
    }),
  );

  app.use('/api/*', csrf(trustedOrigins(env.APP_URL)));

  app.route('/api/health', healthRoutes(pingDb));
  app.route('/api/me', meRoutes(auth, db, env.CONTRIB_SECRET));
  app.route('/api/basecamps', basecampRoutes(auth, db));
  app.route('/api/contributions', contributionRoutes(auth, db, env.CONTRIB_SECRET));
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw));

  app.notFound((c) => c.json(errorBody('not_found', 'Not found'), 404));
  app.onError((error, c) => {
    if (error instanceof HTTPException) {
      return c.json(errorBody('request_error', 'Request failed'), error.status);
    }
    // The route pattern, not the URL: URLs can carry codes, tokens or coordinates.
    console.error(`[api] ${c.req.method} ${routePath(c, -1)} failed:`, safeError(error));
    return c.json(errorBody('internal_error', 'Internal server error'), 500);
  });

  return app;
}
