import { randomBytes } from 'node:crypto';
import * as store from '../db/basecamps.js';
import type { Db } from '../db/pool.js';
import { earliestDay, wibDay } from './days.js';

export const MIN_CONTRIBUTORS = 3;

// 32 symbols without 0/O and 1/I, so `byte & 31` is unbiased: 10 symbols are 50 random bits.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE = new RegExp(`^[${ALPHABET}]{10}$`);
export const newInviteCode = () => Array.from(randomBytes(10), (byte) => ALPHABET[byte & 31]).join('');

export const createBasecamp = (db: Db, userId: string, name: string) =>
  store.insertBasecamp(db, name, newInviteCode(), userId);

export async function joinBasecamp(db: Db, userId: string, input: string) {
  const code = input.toUpperCase().replace(/[\s-]/g, '');
  return CODE.test(code) ? store.insertMembershipByCode(db, code, userId) : undefined;
}

export async function listForUser(db: Db, userId: string) {
  const [memberships, coordinated] = await Promise.all([
    store.listMemberships(db, userId),
    store.listCoordinated(db, userId),
  ]);
  return { memberships, coordinated };
}

/** Undefined unless this user coordinates this basecamp. */
export async function summarize(db: Db, userId: string, basecampId: string) {
  const basecamp = await store.findCoordinated(db, basecampId, userId);
  if (!basecamp) return undefined;
  const from = earliestDay();
  const rows = await store.selectCells(db, basecampId, from, MIN_CONTRIBUTORS);
  const cells = rows.map(({ green, yellow, red, ...cell }) => ({ ...cell, bands: { green, yellow, red } }));
  return { basecamp, minContributors: MIN_CONTRIBUTORS, from, to: wibDay(), cells };
}
