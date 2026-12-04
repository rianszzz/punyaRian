import { useSyncExternalStore } from 'react';
import { getData } from '../data';

/**
 * @returns {{ snapshot: import('../data/recorder').Snapshot, recorder: import('../data/recorder').Recorder,
 *   store: import('../data/store').Store }}
 */
export function useRecorder() {
  const { recorder, store } = getData();
  return { snapshot: useSyncExternalStore(recorder.subscribe, recorder.getSnapshot), recorder, store };
}
