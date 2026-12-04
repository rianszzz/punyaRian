import { useEffect, useState, useSyncExternalStore } from 'react';
import { getData } from '../../data';

/** Reads from the phone, again whenever the running shift gains a minute, stops, or saving changes. */
export function useStored<T>(key: string, load: () => Promise<T>) {
  const { recorder } = getData();
  const live = useSyncExternalStore(recorder.subscribe, () => {
    const { shift, minutes, saveFailed } = recorder.getSnapshot();
    return `${shift?.id}:${minutes.length}:${saveFailed}`;
  });
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; data?: T; error?: boolean }>({ key });

  useEffect(() => {
    let current = true;
    // ready: shifts cut off last time are ended before they are listed.
    recorder.ready.then(load).then(
      (data) => current && setState({ key, data }),
      () => current && setState({ key, error: true }),
    );
    return () => {
      current = false;
    };
    // `load` is a new function each render; `key` says when it means something else.
  }, [key, live, attempt]);

  const fresh = state.key === key ? state : { key };
  const retry = () => {
    setState({ key });
    setAttempt((n) => n + 1);
  };
  return { data: fresh.data, error: !!fresh.error, saveFailed: recorder.getSnapshot().saveFailed, retry };
}
