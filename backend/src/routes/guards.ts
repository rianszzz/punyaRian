import { createMiddleware } from 'hono/factory';
import { validator } from 'hono/validator';
import type { z } from 'zod';
import type { Auth } from '../auth.js';
import { errorBody } from '../errors.js';

export type SessionEnv = { Variables: { user: { id: string; name: string; email: string } } };

/**
 * CSRF protection for our own routes (better-auth only checks its own). Anything that can change
 * state must name a trusted Origin and declare JSON, which another site cannot send without CORS.
 */
export const csrf = (origins: string[]) =>
  createMiddleware(async (c, next) => {
    // better-auth does its own origin check, and the OAuth callback must stay reachable.
    if (['GET', 'HEAD', 'OPTIONS'].includes(c.req.method) || c.req.path.startsWith('/api/auth/')) return next();
    if (!origins.includes(c.req.header('origin') ?? '')) {
      return c.json(errorBody('forbidden_origin', 'Origin not allowed'), 403);
    }
    if (c.req.header('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
      return c.json(errorBody('unsupported_media_type', 'Content-Type must be application/json'), 415);
    }
    return next();
  });

export const requireSession = (auth: Auth) =>
  createMiddleware<SessionEnv>(async (c, next) => {
    const { headers, response: session } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    // Forward cookie refresh/removal, otherwise the browser cookie expires despite activity.
    for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
    if (!session) return c.json(errorBody('unauthorized', 'Login required'), 401);
    c.set('user', session.user);
    return next();
  });

/**
 * Fixed window per signed-in user, in memory: there is one api process. Use after requireSession.
 * Per user rather than per IP because riders share mobile carrier addresses.
 */
export function rateLimit(max: number, windowMinutes: number) {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return createMiddleware<SessionEnv>(async (c, next) => {
    const now = Date.now();
    const key = c.var.user.id;
    let window = windows.get(key);
    if (!window || window.resetAt <= now) {
      if (windows.size >= 10_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
      window = { count: 0, resetAt: now + windowMinutes * 60_000 };
      windows.set(key, window);
    }
    if (++window.count > max) {
      c.header('retry-after', String(Math.ceil((window.resetAt - now) / 1000)));
      return c.json(errorBody('rate_limited', 'Too many requests'), 429);
    }
    return next();
  });
}

/** Validated JSON body. The error names the bad field, never its value. */
export const jsonBody = <T extends z.ZodType>(schema: T) =>
  validator('json', (value, c) => {
    const result = schema.safeParse(value);
    if (result.success) return result.data as z.output<T>;
    const field = result.error.issues[0]?.path.join('.') || 'body';
    return c.json(errorBody('invalid_request', `Invalid request: ${field}`), 400);
  });
