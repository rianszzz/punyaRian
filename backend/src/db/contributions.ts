import type { Db } from './pool.js';

export type ContributionRow = { day: string; hour: number; areaCell: string; band: string; tag: string };

/**
 * False when the user is not a member of the basecamp. Rows must be unique by (day, hour, areaCell).
 * The share lock on the user row makes withdrawal and account deletion wait for this insert, and
 * this insert wait for them, so no pseudonymous row can slip past a deletion.
 */
export function upsertContributions(db: Db, userId: string, basecampId: string, rows: ContributionRow[]) {
  return db.transaction(async (query) => {
    await query('select 1 from "user" where id = $1 for share', [userId]);
    const member = await query('select 1 from membership where basecamp_id = $1 and user_id = $2', [basecampId, userId]);
    if (member.length === 0) return false;
    await query(
      `insert into contribution (basecamp_id, day, hour, area_cell, band, contributor_tag)
       select $1::uuid, t.day, t.hour, t.area_cell, t.band, t.tag
       from unnest($2::date[], $3::smallint[], $4::text[], $5::text[], $6::text[]) as t(day, hour, area_cell, band, tag)
       on conflict (basecamp_id, day, hour, area_cell, contributor_tag) do update set band = excluded.band
       where array_position(array['green','yellow','red'], excluded.band)
           > array_position(array['green','yellow','red'], contribution.band)`,
      [
        basecampId,
        rows.map((r) => r.day),
        rows.map((r) => r.hour),
        rows.map((r) => r.areaCell),
        rows.map((r) => r.band),
        rows.map((r) => r.tag),
      ],
    );
    return true;
  });
}

/**
 * Removes this user's rows in every basecamp and returns how many. Rows carry no user id, so the
 * tag is recomputed for every day present. With deleteUser, the account goes in the same
 * transaction, after the contributions; sessions, memberships and coordinated basecamps cascade.
 */
export function deleteContributions(db: Db, userId: string, tagFor: (day: string) => string, deleteUser: boolean) {
  return db.transaction(async (query) => {
    await query('select 1 from "user" where id = $1 for update', [userId]);
    const days = (await query<{ day: string }>('select distinct day::text as day from contribution')).map((r) => r.day);
    const deleted = await query(
      `delete from contribution c using unnest($1::date[], $2::text[]) as mine(day, tag)
       where c.day = mine.day and c.contributor_tag = mine.tag returning 1`,
      [days, days.map(tagFor)],
    );
    if (deleteUser) await query('delete from "user" where id = $1', [userId]);
    return deleted.length;
  });
}
