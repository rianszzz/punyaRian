import { useEffect, useState } from 'react';

/**
 * `load()` for `key`, run again when `again` changes or on retry(). A late answer is ignored, and while
 * the same key reloads, what it already has stays. `error` is what load rejected with.
 */
export function useLoad(key, load, again) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ key });
  if (state.key !== key) setState({ key }); // never an old answer when a key comes back

  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ key, data }),
      (error) => current && setState({ key, error }),
    );
    return () => {
      current = false;
    };
    // `load` is a new function each render; `key` says when it means something else.
  }, [key, again, attempt]);

  const { data, error } = state.key === key ? state : {};
  const retry = () => {
    setState({ key });
    setAttempt((n) => n + 1);
  };
  return { data, error, retry };
}
