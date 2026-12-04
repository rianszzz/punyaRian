import { createHmac } from 'node:crypto';
import { deleteContributions, upsertContributions, type ContributionRow } from '../db/contributions.js';
import type { Db } from '../db/pool.js';

export type Item = { day: string; hour: number; areaCell: string; band: 'green' | 'yellow' | 'red' };

const SEVERITY = { green: 0, yellow: 1, red: 2 };

/** TRD 5. Changing this formula or CONTRIB_SECRET makes existing rows impossible to withdraw. */
export const contributorTag = (secret: string, userId: string, day: string) =>
  createHmac('sha256', secret).update(`${userId}:${day}`).digest('hex');

/** Number of distinct (day, hour, cell) rows stored, or undefined when the user is not a member. */
export async function contribute(db: Db, secret: string, userId: string, basecampId: string, items: Item[]) {
  // One statement cannot upsert the same key twice: merge here, keeping the worst band.
  const rows = new Map<string, ContributionRow & Item>();
  for (const item of items) {
    const key = `${item.day}/${item.hour}/${item.areaCell}`;
    const seen = rows.get(key);
    if (seen && SEVERITY[seen.band] >= SEVERITY[item.band]) continue;
    rows.set(key, { ...item, tag: contributorTag(secret, userId, item.day) });
  }
  const member = await upsertContributions(db, userId, basecampId, [...rows.values()]);
  return member ? rows.size : undefined;
}

export const withdraw = (db: Db, secret: string, userId: string) =>
  deleteContributions(db, userId, (day) => contributorTag(secret, userId, day), false);

export const deleteAccount = (db: Db, secret: string, userId: string) =>
  deleteContributions(db, userId, (day) => contributorTag(secret, userId, day), true);
