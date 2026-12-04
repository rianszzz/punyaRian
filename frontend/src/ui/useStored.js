import { useSyncExternalStore } from 'react';
import { getData } from '../data';
import { useLoad } from './useLoad';
import { useUnsaved } from './useUnsaved';

/** Reads from the phone, again whenever the running shift gains a minute, stops, or saving changes. */
export function useStored(key, load) {
  const { recorder } = getData();
  const live = useSyncExternalStore(recorder.subscribe, () => {
    const { shift, minutes } = recorder.getSnapshot();
    return `${shift?.id}:${minutes.length}`;
  });
  const unsaved = useUnsaved();
  return useLoad(key, load, `${live}:${unsaved}`);
}
