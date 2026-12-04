import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';

import { MIN_CONTRIBUTORS, selectCells } from './contributions.js';
import { earliestDay, wibDay } from './days.js';
import { errorBody } from './errors.js';
import { jsonBody, rateLimit, requireSession } from './guards.js';

// 32 symbols without 0/O and 1/I, so `byte & 31` is unbiased: 10 symbols are 50 random bits.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
// The code length (10), code input limit (32) and name limit (60) are mirrored in
// frontend/src/domain/community.js: change both together.
const CODE_LENGTH = 10;
const CODE = new RegExp(`^[${ALPHABET}]{${CODE_LENGTH}}$`);
export const newInviteCode = () => Array.from(randomBytes(CODE_LENGTH), (byte) => ALPHABET[byte & 31]).join('');

// \p{Cc}: control characters, including NUL, which Postgres cannot store.
const create = z.strictObject({
  name: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .regex(/^\P{Cc}*$/u),
});
const join = z.strictObject({ inviteCode: z.string().max(32) });

/**
 * @typedef {{ day: string, hour: number, areaCell: string, contributors: number,
 *   bands: { green: number, yellow: number, red: number } }} SummaryCell
 * @typedef {{ basecamp: { id: string, name: string }, minContributors: number,
 *   from: string, to: string, cells: SummaryCell[] }} BasecampSummary
 */

async function createBasecamp(db, userId, name) {
  const [row] = await db.query(
    `insert into basecamp (name, invite_code, coordinator_id) values ($1, $2, $3)
     returning id, name, invite_code as "inviteCode"`,
    [name, newInviteCode(), userId],
  );
  return row;
}

async function joinBasecamp(db, userId, input) {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  if (!CODE.test(code)) return undefined;
  const [row] = await db.query(
    `with target as (select id, name from basecamp where invite_code = $1),
          joined as (insert into membership (basecamp_id, user_id) select id, $2 from target on conflict do nothing)
     select id, name from target`,
    [code, userId],
  );
  return row;
}

export async function listForUser(db, userId) {
  const [memberships, coordinated] = await Promise.all([
    db.query(
      `select b.id, b.name from membership m join basecamp b on b.id = m.basecamp_id
     where m.user_id = $1 order by m.joined_at, b.id`,
      [userId],
    ),
    db.query(
      'select id, name, invite_code as "inviteCode" from basecamp where coordinator_id = $1 order by created_at, id',
      [userId],
    ),
  ]);
  return { memberships, coordinated };
}

/**
 * Undefined unless this user coordinates this basecamp.
 * @returns {Promise<BasecampSummary | undefined>}
 */
async function summarize(db, userId, basecampId) {
  const [basecamp] = await db.query('select id, name from basecamp where id = $1 and coordinator_id = $2', [
    basecampId,
    userId,
  ]);
  if (!basecamp) return undefined;
  const from = earliestDay();
  const cells = await selectCells(db, basecampId, from);
  return { basecamp, minContributors: MIN_CONTRIBUTORS, from, to: wibDay(), cells };
}

export function basecampRoutes(auth, db) {
  return new Hono()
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
