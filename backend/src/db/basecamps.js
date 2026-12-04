export const listMemberships = (db, userId) =>
  db.query(
    `select b.id, b.name from membership m join basecamp b on b.id = m.basecamp_id
     where m.user_id = $1 order by m.joined_at, b.id`,
    [userId],
  );

export const listCoordinated = (db, userId) =>
  db.query(
    'select id, name, invite_code as "inviteCode" from basecamp where coordinator_id = $1 order by created_at, id',
    [userId],
  );

export async function insertBasecamp(db, name, inviteCode, coordinatorId) {
  const [row] = await db.query(
    `insert into basecamp (name, invite_code, coordinator_id) values ($1, $2, $3)
     returning id, name, invite_code as "inviteCode"`,
    [name, inviteCode, coordinatorId],
  );
  return row;
}

/** Joining twice is a no-op. Undefined when no basecamp has this code. */
export async function insertMembershipByCode(db, inviteCode, userId) {
  const [row] = await db.query(
    `with target as (select id, name from basecamp where invite_code = $1),
          joined as (insert into membership (basecamp_id, user_id) select id, $2 from target on conflict do nothing)
     select id, name from target`,
    [inviteCode, userId],
  );
  return row;
}

export async function findCoordinated(db, basecampId, userId) {
  const [row] = await db.query('select id, name from basecamp where id = $1 and coordinator_id = $2', [
    basecampId,
    userId,
  ]);
  return row;
}

/**
 * The privacy threshold (TRD 5): grouped per day, hour and cell, never across days, because one
 * rider has a different tag every day. Groups below the threshold never leave the database.
 */
export const selectCells = (db, basecampId, fromDay, minContributors) =>
  db.query(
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
    [basecampId, fromDay, minContributors],
  );
