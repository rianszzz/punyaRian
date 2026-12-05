import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

function fakeWakeLock(request) {
  const sentinels = [];
  const spy = vi.fn(
    request ??
      (async () => {
        const sentinel = {
          released: false,
          release: vi.fn(async () => void (sentinel.released = true)),
        };
        sentinels.push(sentinel);
        return sentinel;
      }),
  );
  Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: spy } });
  return { spy, sentinels };
}

const becomeVisible = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')));

afterEach(() => void Reflect.deleteProperty(navigator, 'wakeLock'));

describe('useWakeLock', () => {
  it('holds the lock only while active', async () => {
    const { spy, sentinels } = fakeWakeLock();
    const hook = renderHook(({ active }) => useWakeLock(active), { initialProps: { active: false } });
    expect(spy).not.toHaveBeenCalled();
    await act(async () => hook.rerender({ active: true }));
    expect(spy).toHaveBeenCalledWith('screen');
    await act(async () => hook.rerender({ active: false }));
    expect(sentinels[0].released).toBe(true);
  });

  it('asks again after the browser dropped it', async () => {
    const { spy, sentinels } = fakeWakeLock();
    renderHook(() => useWakeLock(true));
    await act(async () => {});
    sentinels[0].released = true; // what hiding the page does
    await becomeVisible();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('stays quiet where the browser has no wake lock', async () => {
    const hook = renderHook(() => useWakeLock(true));
    await becomeVisible();
    // A throw here, or an unhandled rejection anywhere, fails the run.
    hook.unmount();
  });

  it('asks again after being refused, and then holds the lock', async () => {
    const sentinel = { released: false, release: vi.fn(async () => {}) };
    let refuse = true;
    fakeWakeLock(async () => {
      if (refuse) throw new Error('NotAllowedError');
      return sentinel;
    });
    const hook = renderHook(() => useWakeLock(true));
    await act(async () => {});
    refuse = false;
    await becomeVisible();
    hook.unmount();
    expect(sentinel.release).toHaveBeenCalledOnce();
  });
});
