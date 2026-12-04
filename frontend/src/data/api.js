// The same-origin API (TRD 4). The session is an httpOnly cookie: no token or account data is
// kept on the phone, and the service worker does not cache /api. Monitoring never calls this.
import { MAX_ROWS } from '../domain/community';
import { SERVER_UNREACHABLE_COPY, SESSION_EXPIRED_COPY } from '../domain/copy';

/** @typedef {{ id: string, name: string }} Basecamp */
/** @typedef {Basecamp & { inviteCode: string }} CoordinatedBasecamp */
/**
 * GET /api/me
 * @typedef {{ id: string, name: string, email: string, memberships: Basecamp[],
 *   coordinated: CoordinatedBasecamp[] }} Me
 */
/**
 * GET /api/basecamps/:id/summary
 * @typedef {{ basecamp: Basecamp, minContributors: number, from: string, to: string,
 *   cells: import('../domain/community').Cell[] }} BasecampSummary
 */
/** DELETE /api/me and /api/contributions. @typedef {{ deletedContributions: number }} Deleted */

/** status 0: the server was not reached. */
export class ApiError extends Error {
  status;
  code;

  constructor(status, code, message = code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function errorText(error) {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 0) return `${SERVER_UNREACHABLE_COPY} Cek koneksi internet lalu coba lagi.`;
  if (status === 401) return SESSION_EXPIRED_COPY;
  if (status === 429) return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
  return 'Server belum bisa memproses permintaan. Coba lagi.';
}

async function request(method, path, body) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      // The server refuses a write without this header, body or not.
      headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // Ours: {error:{code,message}}. better-auth (/api/auth/*): {code,message}.
    const error = data?.error ?? data;
    throw new ApiError(response.status, error?.code ?? 'http_error', error?.message);
  }
  if (data === null) throw new ApiError(response.status, 'bad_response');
  return data;
}

// Screens change things through account.js, which adds the steps that must follow.
/** @returns {Promise<Me>} */
export const getMe = () => request('GET', '/me');
/** @returns {Promise<Deleted>} */
export const deleteAccount = () => request('DELETE', '/me');
/** @returns {Promise<Deleted>} */
export const withdrawContributions = () => request('DELETE', '/contributions');
/** @returns {Promise<CoordinatedBasecamp>} */
export const createBasecamp = (name) => request('POST', '/basecamps', { name });
/** @returns {Promise<Basecamp>} */
export const joinBasecamp = (inviteCode) => request('POST', '/basecamps/join', { inviteCode });
/** @returns {Promise<BasecampSummary>} */
export const getSummary = (basecampId) => request('GET', `/basecamps/${encodeURIComponent(basecampId)}/summary`);
export const signOut = () => request('POST', '/auth/sign-out', {});

/**
 * In requests of at most 500 rows. Sending the same rows again is harmless: the server merges them.
 * @param {string} basecampId
 * @param {import('../domain/community').ShareRow[]} rows
 * @returns {Promise<number>} rows accepted
 */
export async function sendContributions(basecampId, rows) {
  let accepted = 0;
  for (let i = 0; i < rows.length; i += MAX_ROWS) {
    const items = rows.slice(i, i + MAX_ROWS);
    accepted += (await request('POST', '/contributions', { basecampId, items })).accepted;
  }
  return accepted;
}

// Set just before leaving for Google, so that coming back does not replay the splash (T-41b).
const TRIP = 'oauth';

export function returningFromGoogle() {
  try {
    return sessionStorage.getItem(TRIP) !== null;
  } catch {
    return false; // storage blocked
  }
}

export function forgetGoogleTrip() {
  try {
    sessionStorage.removeItem(TRIP);
  } catch {
    // storage blocked
  }
}

/** Leaves the app for Google. `returnTo` is a path of this app, also used when login fails. */
export async function signInWithGoogle(returnTo) {
  const { url } = await request('POST', '/auth/sign-in/social', {
    provider: 'google',
    callbackURL: returnTo,
    errorCallbackURL: returnTo,
  });
  if (!url || !/^https?:\/\//.test(url)) throw new ApiError(200, 'bad_response');
  try {
    sessionStorage.setItem(TRIP, '1');
  } catch {
    // storage blocked: the splash plays once more
  }
  location.assign(url);
}
