import { useSyncExternalStore } from 'react';
import { getData } from '../data';

/** True while something is only in memory (the store decides). */
export function useUnsaved() {
  const { store } = getData();
  return useSyncExternalStore(store.subscribe, store.unsaved);
}
