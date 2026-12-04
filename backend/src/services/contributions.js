import { createHmac } from 'node:crypto';
import { deleteContributions, upsertContributions } from '../db/contributions.js';

const SEVERITY = { green: 0, yellow: 1, red: 2 };

/** TRD 5. Changing this formula or CONTRIB_SECRET makes existing rows impossible to withdraw. */
export const contributorTag = (secret, userId, day) =>
  createHmac('sha256', secret).update(`${userId}:${day}`).digest('hex');

/** Number of distinct (day, hour, cell) rows stored, or undefined when the user is not a member. */
export async function contribute(db, secret, userId, basecampId, items) {
  // One statement cannot upsert the same key twice: merge here, keeping the worst band.
  const rows = new Map();
  for (const item of items) {
    const key = `${item.day}/${item.hour}/${item.areaCell}`;
    const seen = rows.get(key);
    if (seen && SEVERITY[seen.band] >= SEVERITY[item.band]) continue;
    rows.set(key, { ...item, tag: contributorTag(secret, userId, item.day) });
  }
  const member = await upsertContributions(db, userId, basecampId, [...rows.values()]);
  return member ? rows.size : undefined;
}

export const withdraw = (db, secret, userId) =>
  deleteContributions(db, userId, (day) => contributorTag(secret, userId, day), false);

export const deleteAccount = (db, secret, userId) =>
  deleteContributions(db, userId, (day) => contributorTag(secret, userId, day), true);
