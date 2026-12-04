import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWakeLock } from './useWakeLock';

function fakeWakeLock(request?: () => Promise<unknown>) {
  const sentinels: { released: boolean; release: () => Promise<void> }[] = [];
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
    expect(sentinels[0]!.released).toBe(true);
  });

  it('asks again after the browser dropped it', async () => {
    const { spy, sentinels } = fakeWakeLock();
    renderHook(() => useWakeLock(true));
    await act(async () => {});
    sentinels[0]!.released = true; // what hiding the page does
    await becomeVisible();
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('is silent when unsupported or refused', async () => {
    expect(() => renderHook(() => useWakeLock(true))).not.toThrow();
    const { spy } = fakeWakeLock(async () => Promise.reject(new Error('NotAllowedError')));
    renderHook(() => useWakeLock(true));
    await act(async () => {});
    expect(spy).toHaveBeenCalled(); // an unhandled rejection would fail the run
  });
});
