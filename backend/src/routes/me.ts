import { Hono } from 'hono';
import type { Auth } from '../auth.js';
import { errorBody } from '../errors.js';

export function meRoutes(auth: Auth) {
  return new Hono().get('/', async (c) => {
    const { headers, response: session } = await auth.api.getSession({
      headers: c.req.raw.headers,
      returnHeaders: true,
    });
    // Forward cookie refresh/removal, otherwise the browser cookie expires despite activity.
    for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
    if (!session) return c.json(errorBody('unauthorized', 'Login required'), 401);
    const { id, name, email } = session.user;
    return c.json({ id, name, email });
  });
}
