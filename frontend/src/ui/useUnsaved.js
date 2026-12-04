import { useSyncExternalStore } from 'react';
import { getData } from '../data';

export function useUnsaved() {
  const { store } = getData();
  return useSyncExternalStore(store.subscribe, store.unsaved);
}
