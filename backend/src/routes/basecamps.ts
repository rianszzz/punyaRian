import { Hono } from 'hono';
import { z } from 'zod';
import type { Auth } from '../auth.js';
import type { Db } from '../db/pool.js';
import { errorBody } from '../errors.js';
import { createBasecamp, joinBasecamp, summarize } from '../services/basecamps.js';
import { jsonBody, rateLimit, requireSession, type SessionEnv } from './guards.js';

// \p{Cc}: control characters, including NUL, which Postgres cannot store.
const create = z.strictObject({ name: z.string().trim().min(1).max(60).regex(/^\P{Cc}*$/u) });
const join = z.strictObject({ inviteCode: z.string().max(32) });

export function basecampRoutes(auth: Auth, db: Db) {
  return new Hono<SessionEnv>()
    .use(requireSession(auth))
    .post('/', rateLimit(5, 60), jsonBody(create), async (c) => {
      return c.json(await createBasecamp(db, c.var.user.id, c.req.valid('json').name), 201);
    })
    .post('/join', rateLimit(10, 15), jsonBody(join), async (c) => {
      const basecamp = await joinBasecamp(db, c.var.user.id, c.req.valid('json').inviteCode);
      return basecamp ? c.json(basecamp) : c.json(errorBody('invalid_code', 'Invite code not found'), 404);
    })
    .get('/:id/summary', async (c) => {
      const id = z.uuid().safeParse(c.req.param('id'));
      const summary = id.success ? await summarize(db, c.var.user.id, id.data) : undefined;
      // Same answer for "does not exist" and "not yours".
      return summary ? c.json(summary) : c.json(errorBody('not_found', 'Basecamp not found'), 404);
    });
}
