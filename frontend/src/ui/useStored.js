import { useSyncExternalStore } from 'react';
import { getData } from '../data';
import { useLoad } from './useLoad';
import { useUnsaved } from './useUnsaved';

export function useStored(key, load) {
  const { recorder } = getData();
  const live = useSyncExternalStore(recorder.subscribe, () => {
    const { shift, minutes } = recorder.getSnapshot();
    return `${shift?.id}:${minutes.length}`;
  });
  const unsaved = useUnsaved();
  return useLoad(key, load, `${live}:${unsaved}`);
}
