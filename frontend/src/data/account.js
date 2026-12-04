import * as api from './api';
import { getData } from './index';
import { session } from './session';

async function checked(request) {
  try {
    return await request;
  } catch (error) {
    session.check(error);
    throw error;
  }
}

/**
 * @param {string} inviteCode
 * @param {(basecamp: import('./api').Basecamp) => void} [onJoined]
 */
export async function join(inviteCode, onJoined) {
  const basecamp = await checked(api.joinBasecamp(inviteCode));
  onJoined?.(basecamp);
  await session.refresh();
}

/**
 * @param {string} name
 * @param {(basecamp: import('./api').CoordinatedBasecamp) => void} onCreated
 */
export async function create(name, onCreated) {
  const basecamp = await checked(api.createBasecamp(name));
  onCreated(basecamp);
  await session.refresh();
}

export async function signOut() {
  await checked(api.signOut());
  session.end();
}

/** With the server rows gone, so is the consent to share. */
async function revokeShare(request) {
  const { deletedContributions } = await checked(request);
  const saved = await getData().store.setConsent('share', false);
  return { deletedContributions, saved };
}

/** @returns {Promise<import('./api').Deleted & { saved: boolean }>} */
export const withdraw = () => revokeShare(api.withdrawContributions());

/** @returns {Promise<import('./api').Deleted & { saved: boolean }>} */
export async function deleteAccount() {
  const result = await revokeShare(api.deleteAccount());
  session.end();
  return result;
}

/**
 * F-32: records the consent, then sends.
 * @param {string} basecampId
 * @param {import('../domain/community').ShareRow[]} rows
 * @returns {Promise<number>} rows accepted
 */
export async function share(basecampId, rows) {
  await getData().store.setConsent('share', true);
  return checked(api.sendContributions(basecampId, rows));
}

/** @returns {Promise<import('./api').BasecampSummary>} */
export const getSummary = (basecampId) => checked(api.getSummary(basecampId));
