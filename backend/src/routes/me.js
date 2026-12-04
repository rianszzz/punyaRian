import { Hono } from 'hono';

import { listForUser } from '../services/basecamps.js';
import { deleteAccount } from '../services/contributions.js';
import { rateLimit, requireSession } from './guards.js';

export function meRoutes(auth, db, contribSecret) {
  return new Hono()
    .use(requireSession(auth))
    .get('/', async (c) => {
      const { id, name, email } = c.var.user;
      return c.json({ id, name, email, ...(await listForUser(db, id)) });
    })
    .delete('/', rateLimit(5, 10), async (c) => {
      const deletedContributions = await deleteAccount(db, contribSecret, c.var.user.id);
      // The session row is already gone (cascade); this expires the cookies in the browser.
      const { headers } = await auth.api.signOut({ headers: c.req.raw.headers, returnHeaders: true });
      for (const cookie of headers.getSetCookie()) c.header('set-cookie', cookie, { append: true });
      return c.json({ deletedContributions });
    });
}
