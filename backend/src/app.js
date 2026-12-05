import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import { trustedOrigins } from './auth.js';
import { basecampRoutes } from './basecamps.js';
import { contributionRoutes } from './contributions.js';
import { errorBody, safeError } from './errors.js';
import { csrf } from './guards.js';
import { healthRoutes } from './health.js';
import { meRoutes } from './me.js';

// Keep in step with client_max_body_size in deploy/nginx/default.conf.
const MAX_BODY_BYTES = 64 * 1024;

/**
 * @typedef {object} AppDependencies
 * @property {ReturnType<typeof import('./auth.js').createAuth>} auth
 * @property {import('./db/pool.js').Db} db
 * @property {{ APP_URL: string, CONTRIB_SECRET: string }} env
 */

/** @param {AppDependencies} dependencies */
export function createApp({ auth, db, env }) {
  const app = new Hono();

  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorBody('payload_too_large', 'Request body exceeds 64 KB'), 413),
    }),
  );

  app.use('/api/*', csrf(trustedOrigins(env.APP_URL)));

  app.route('/api/health', healthRoutes(db));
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
