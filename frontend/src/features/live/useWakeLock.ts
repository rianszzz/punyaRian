import { useEffect } from 'react';

/**
 * Keeps the screen on while `active`, so recording is not throttled (T-34a). The browser drops
 * the lock when the page is hidden, so it is asked again on return. Unsupported or refused: nothing.
 */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    let lock: WakeLockSentinel | undefined;
    let ended = false;
    const release = (sentinel?: WakeLockSentinel) => void sentinel?.release().catch(() => {});

    async function acquire() {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock?.request('screen');
        if (ended || (lock && !lock.released)) release(next);
        else lock = next;
      } catch {
        // refused (battery saver, no permission): the shift still records
      }
    }

    document.addEventListener('visibilitychange', acquire);
    void acquire();
    return () => {
      ended = true;
      document.removeEventListener('visibilitychange', acquire);
      release(lock);
    };
  }, [active]);
}
