import { Hono } from 'hono';
import { z } from 'zod';
import type { Auth } from '../auth.js';
import type { Db } from '../db/pool.js';
import { errorBody } from '../errors.js';
import { contribute, withdraw } from '../services/contributions.js';
import { earliestDay, wibDay } from '../services/days.js';
import { jsonBody, rateLimit, requireSession, type SessionEnv } from './guards.js';

export const MAX_ITEMS = 500;

/** "lat,lon" with exactly 2 decimals. Re-formatted so one place has one spelling ("-0.00" -> "0.00"). */
const areaCell = z
  .string()
  .regex(/^-?\d{1,2}\.\d{2},-?\d{1,3}\.\d{2}$/)
  .transform((cell) => cell.split(',').map(Number) as [number, number])
  .refine(([lat, lon]) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
  .transform(([lat, lon]) => `${lat.toFixed(2)},${lon.toFixed(2)}`);

// Strict objects: a client that sends anything beyond F-33 (a name, a reading) is rejected.
const item = z.strictObject({
  day: z.iso.date().refine((day) => day >= earliestDay() && day <= wibDay()),
  hour: z.int().min(0).max(23),
  areaCell,
  band: z.enum(['green', 'yellow', 'red']),
});
const upload = z.strictObject({ basecampId: z.uuid(), items: z.array(item).min(1).max(MAX_ITEMS) });

export function contributionRoutes(auth: Auth, db: Db, contribSecret: string) {
  return new Hono<SessionEnv>()
    .use(requireSession(auth))
    .post('/', rateLimit(30, 10), jsonBody(upload), async (c) => {
      const { basecampId, items } = c.req.valid('json');
      const accepted = await contribute(db, contribSecret, c.var.user.id, basecampId, items);
      return accepted === undefined
        ? c.json(errorBody('not_found', 'Basecamp not found'), 404)
        : c.json({ accepted });
    })
    .delete('/', rateLimit(10, 10), async (c) => {
      return c.json({ deletedContributions: await withdraw(db, contribSecret, c.var.user.id) });
    });
}
