import { useEffect, useSyncExternalStore } from 'react';
import { session } from '../data/session';

/**
 * The signed-in account. With `load`, asks the server again when the caller appears.
 * @returns {import('../data/session').Session}
 */
export function useSession(load = true) {
  const value = useSyncExternalStore(session.subscribe, session.get);
  useEffect(() => {
    if (load) void session.refresh();
  }, [load]);
  return value;
}
