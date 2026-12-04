import { ApiError, getMe } from './api';

/**
 * Who is signed in, in memory only. 'error': the server could not say.
 * @typedef {{ status: 'loading' } | { status: 'error' } | { status: 'out', expired?: boolean } |
 *   { status: 'in', me: import('./api').Me }} Session
 */

/** @type {Session} */
let current = { status: 'loading' };
let generation = 0; // an older answer never overwrites a newer state
const listeners = new Set();

function set(next) {
  current = next;
  listeners.forEach((listener) => listener());
}

export const session = {
  /** @returns {Session} */
  get: () => current,
  subscribe(listener) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  async refresh() {
    const mine = ++generation;
    if (current.status === 'error') set({ status: 'loading' });
    try {
      const me = await getMe();
      if (mine === generation) set({ status: 'in', me });
    } catch (error) {
      if (mine !== generation) return;
      if (error instanceof ApiError && error.status === 401) {
        set({ status: 'out', expired: current.status === 'in' });
      } else if (current.status === 'loading') {
        set({ status: 'error' }); // otherwise keep what was known; the next action says it failed
      }
    }
  },
  /** Signed out or account deleted. */
  end() {
    generation++;
    set({ status: 'out' });
  },
  /** For a failed action: a 401 means the session is gone. */
  check(error) {
    if (error instanceof ApiError && error.status === 401) {
      generation++;
      set({ status: 'out', expired: true });
    }
  },
  /** For tests. */
  reset() {
    generation++;
    set({ status: 'loading' });
  },
};
