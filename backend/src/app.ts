import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { routePath } from 'hono/route';
import type { Auth } from './auth.js';
import { errorBody, safeError } from './errors.js';
import { healthRoutes } from './routes/health.js';
import { meRoutes } from './routes/me.js';

export const MAX_BODY_BYTES = 64 * 1024;

export function createApp({ auth, pingDb }: { auth: Auth; pingDb: () => Promise<unknown> }) {
  const app = new Hono();

  app.use(
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: (c) => c.json(errorBody('payload_too_large', 'Request body exceeds 64 KB'), 413),
    }),
  );

  app.route('/api/health', healthRoutes(pingDb));
  app.route('/api/me', meRoutes(auth));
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
