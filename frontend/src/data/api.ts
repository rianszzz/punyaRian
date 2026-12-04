// The same-origin API (TRD 4). The session is an httpOnly cookie: no token or account data is
// kept on the phone, and the service worker does not cache /api. Monitoring never calls this.
import { MAX_ROWS, type Cell, type ShareRow } from '../domain/community';

export type Basecamp = { id: string; name: string };
export type CoordinatedBasecamp = Basecamp & { inviteCode: string };
export type Me = {
  id: string;
  name: string;
  email: string;
  memberships: Basecamp[];
  coordinated: CoordinatedBasecamp[];
};
export type Summary = { basecamp: Basecamp; minContributors: number; from: string; to: string; cells: Cell[] };

/** status 0: the server was not reached. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message = code,
  ) {
    super(message);
  }
}

export function errorText(error: unknown): string {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 0) return 'Server tidak bisa dihubungi. Cek koneksi internet lalu coba lagi.';
  if (status === 401) return 'Sesi sudah berakhir. Masuk lagi.';
  if (status === 429) return 'Terlalu banyak percobaan. Tunggu beberapa menit lalu coba lagi.';
  return 'Server belum bisa memproses permintaan. Coba lagi.';
}

type ErrorBody = { code?: string; message?: string };

async function request<T>(method: 'GET' | 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      cache: 'no-store',
      // The server refuses a write without this header, body or not.
      headers: method === 'GET' ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout?.(15_000),
    });
  } catch {
    throw new ApiError(0, 'offline');
  }
  const data = (await response.json().catch(() => null)) as (ErrorBody & { error?: ErrorBody }) | null;
  if (!response.ok) {
    // Ours: {error:{code,message}}. better-auth (/api/auth/*): {code,message}.
    const error = data?.error ?? data;
    throw new ApiError(response.status, error?.code ?? 'http_error', error?.message);
  }
  if (data === null) throw new ApiError(response.status, 'bad_response');
  return data as T;
}

export const getMe = () => request<Me>('GET', '/me');
export const deleteAccount = () => request<{ deletedContributions: number }>('DELETE', '/me');
export const withdrawContributions = () => request<{ deletedContributions: number }>('DELETE', '/contributions');
export const createBasecamp = (name: string) => request<CoordinatedBasecamp>('POST', '/basecamps', { name });
export const joinBasecamp = (inviteCode: string) => request<Basecamp>('POST', '/basecamps/join', { inviteCode });
export const getSummary = (basecampId: string) =>
  request<Summary>('GET', `/basecamps/${encodeURIComponent(basecampId)}/summary`);
export const signOut = () => request<unknown>('POST', '/auth/sign-out', {});

/** In requests of at most 500 rows. Sending the same rows again is harmless: the server merges them. */
export async function sendContributions(basecampId: string, rows: ShareRow[]): Promise<number> {
  let accepted = 0;
  for (let i = 0; i < rows.length; i += MAX_ROWS) {
    const items = rows.slice(i, i + MAX_ROWS);
    accepted += (await request<{ accepted: number }>('POST', '/contributions', { basecampId, items })).accepted;
  }
  return accepted;
}

// Set just before leaving for Google, so that coming back does not replay the splash (T-41b).
const TRIP = 'oauth';

export function returningFromGoogle(): boolean {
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
export async function signInWithGoogle(returnTo: string): Promise<void> {
  const { url } = await request<{ url?: string }>('POST', '/auth/sign-in/social', {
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
