import { createHmac } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';

import { earliestDay, wibDay } from './days.js';
import { errorBody } from './errors.js';
import { jsonBody, rateLimit, requireSession } from './guards.js';

// MIN_CONTRIBUTORS, MAX_ITEMS and BANDS (and MAX_AGE_DAYS in days.js) are mirrored in
// frontend/src/domain/community.js: change both together.
export const MIN_CONTRIBUTORS = 3;
const MAX_ITEMS = 500;
/** Best to worst. Of two bands for the same key, the later one in this list is kept. */
const BANDS = ['green', 'yellow', 'red'];

/**
 * @typedef {{ day: string, hour: number, areaCell: string, band: 'green' | 'yellow' | 'red' }} ContributionItem
 *   One uploaded reading after validation. day (YYYY-MM-DD) and hour are WIB.
 * @typedef {{ basecamp_id: string, day: string, hour: number, area_cell: string, band: string, contributor_tag: string }} ContributionRow
 *   The stored row, besides the id and created_at set by the database. It holds no user id.
 */

/** "lat,lon" with exactly 2 decimals. Re-formatted so one place has one spelling ("-0.00" -> "0.00"). */
const areaCell = z
  .string()
  .regex(/^-?\d{1,2}\.\d{2},-?\d{1,3}\.\d{2}$/)
  .transform((cell) => cell.split(',').map(Number))
  .refine(([lat, lon]) => Math.abs(lat) <= 90 && Math.abs(lon) <= 180)
  .transform(([lat, lon]) => `${lat.toFixed(2)},${lon.toFixed(2)}`);

// Strict objects: a client that sends anything beyond F-33 (a name, a reading) is rejected.
const item = z.strictObject({
  day: z.iso.date().refine((day) => day >= earliestDay() && day <= wibDay()),
  hour: z.int().min(0).max(23),
  areaCell,
  band: z.enum(BANDS),
});
const upload = z.strictObject({ basecampId: z.uuid(), items: z.array(item).min(1).max(MAX_ITEMS) });

/** TRD 5. Changing this formula or CONTRIB_SECRET makes existing rows impossible to withdraw. */
export const contributorTag = (secret, userId, day) =>
  createHmac('sha256', secret).update(`${userId}:${day}`).digest('hex');

/**
 * False when the user is not a member of the basecamp. Rows must be unique by (day, hour, areaCell).
 * The share lock on the user row makes withdrawal and account deletion wait for this insert, and
 * this insert wait for them, so no pseudonymous row can slip past a deletion.
 * @param {(ContributionItem & { tag: string })[]} rows
 */
function upsertContributions(db, userId, basecampId, rows) {
  return db.transaction(async (query) => {
    await query('select 1 from "user" where id = $1 for share', [userId]);
    const member = await query('select 1 from membership where basecamp_id = $1 and user_id = $2', [
      basecampId,
      userId,
    ]);
    if (member.length === 0) return false;
    await query(
      `insert into contribution (basecamp_id, day, hour, area_cell, band, contributor_tag)
       select $1::uuid, t.day, t.hour, t.area_cell, t.band, t.tag
       from unnest($2::date[], $3::smallint[], $4::text[], $5::text[], $6::text[]) as t(day, hour, area_cell, band, tag)
       on conflict (basecamp_id, day, hour, area_cell, contributor_tag) do update set band = excluded.band
       where array_position($7::text[], excluded.band) > array_position($7::text[], contribution.band)`,
      [
        basecampId,
        rows.map((r) => r.day),
        rows.map((r) => r.hour),
        rows.map((r) => r.areaCell),
        rows.map((r) => r.band),
        rows.map((r) => r.tag),
        BANDS,
      ],
    );
    return true;
  });
}

/**
 * Number of distinct (day, hour, cell) rows stored, or undefined when the user is not a member.
 * @param {ContributionItem[]} items
 */
async function contribute(db, secret, userId, basecampId, items) {
  // One statement cannot upsert the same key twice: merge here, keeping the worst band.
  const rows = new Map();
  for (const item of items) {
    const key = `${item.day}/${item.hour}/${item.areaCell}`;
    const seen = rows.get(key);
    if (seen && BANDS.indexOf(seen.band) >= BANDS.indexOf(item.band)) continue;
    rows.set(key, { ...item, tag: contributorTag(secret, userId, item.day) });
  }
  const member = await upsertContributions(db, userId, basecampId, [...rows.values()]);
  return member ? rows.size : undefined;
}

/**
 * Removes this user's rows in every basecamp and returns how many. Rows carry no user id, so the
 * tag is recomputed for every day present. With deleteUser, the account goes in the same
 * transaction, after the contributions; sessions, memberships and coordinated basecamps cascade.
 */
function deleteContributions(db, secret, userId, deleteUser) {
  return db.transaction(async (query) => {
    await query('select 1 from "user" where id = $1 for update', [userId]);
    const days = (await query('select distinct day::text as day from contribution')).map((r) => r.day);
    const deleted = await query(
      `delete from contribution c using unnest($1::date[], $2::text[]) as mine(day, tag)
       where c.day = mine.day and c.contributor_tag = mine.tag returning 1`,
      [days, days.map((day) => contributorTag(secret, userId, day))],
    );
    if (deleteUser) await query('delete from "user" where id = $1', [userId]);
    return deleted.length;
  });
}

export const deleteAccount = (db, secret, userId) => deleteContributions(db, secret, userId, true);

/**
 * The privacy threshold (TRD 5): grouped per day, hour and cell, never across days, because one
 * rider has a different tag every day. Groups below the threshold never leave the database.
 */
export async function selectCells(db, basecampId, fromDay) {
  const rows = await db.query(
    `select day::text as day, hour, area_cell as "areaCell",
            count(distinct contributor_tag)::int as contributors,
            (count(*) filter (where band = 'green'))::int as green,
            (count(*) filter (where band = 'yellow'))::int as yellow,
            (count(*) filter (where band = 'red'))::int as red
     from contribution
     where basecamp_id = $1 and day >= $2::date
     group by contribution.day, hour, area_cell
     having count(distinct contributor_tag) >= $3
     order by contribution.day desc, hour, area_cell`,
    [basecampId, fromDay, MIN_CONTRIBUTORS],
  );
  return rows.map(({ green, yellow, red, ...cell }) => ({ ...cell, bands: { green, yellow, red } }));
}

export function contributionRoutes(auth, db, contribSecret) {
  return new Hono()
    .use(requireSession(auth))
    .post('/', rateLimit(30, 10), jsonBody(upload), async (c) => {
      const { basecampId, items } = c.req.valid('json');
      const accepted = await contribute(db, contribSecret, c.var.user.id, basecampId, items);
      return accepted === undefined ? c.json(errorBody('not_found', 'Basecamp not found'), 404) : c.json({ accepted });
    })
    .delete('/', rateLimit(10, 10), async (c) => {
      return c.json({ deletedContributions: await deleteContributions(db, contribSecret, c.var.user.id, false) });
    });
}
