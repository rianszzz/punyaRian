import 'fake-indexeddb/auto';
import { act } from '@testing-library/react';
import { IDBObjectStore } from 'fake-indexeddb';
import { vi } from 'vitest';

import { createRecorder } from '../data/recorder';
import { createStore } from '../data/store';

export const START = Date.UTC(2026, 11, 4, 2, 0, 0);
let databases = 0;

/** Every write to one object store fails, as when the disk is full. */
export function breakWrites(storeName) {
  const original = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
    if (this.name === storeName) throw new DOMException('full', 'QuotaExceededError');
    return original.apply(this, args);
  });
}

/** The real store and recorder, with a hand-driven feed and geolocation. */
export function createFakes({ locationAllowed = true } = {}) {
  let emit = null;
  let onFix = null;
  let second = 0;
  let phoneClock = START;

  const feed = {
    simulated: true,
    now: () => START,
    start(onReading) {
      emit = onReading;
      return () => void (emit = null);
    },
  };
  const geo = {
    request: vi.fn(async () => locationAllowed),
    watch(fix) {
      onFix = fix;
      return () => void (onFix = null);
    },
  };
  const store = createStore(`ui-test-${++databases}`);
  const recorder = createRecorder({ store, feed, geolocation: geo });

  return {
    store,
    recorder,
    geo,
    /** Feeds `seconds` readings of raw `pm25` (RH 70, so corrected = 0.524 * pm25 - 0.284). */
    readings(seconds, pm25) {
      act(() => {
        for (let i = 0; i < seconds; i++) emit({ t: START + second++ * 1000, pm25, pm10: 48, temp: 31, rh: 70 });
      });
    },
    /** Stands still for `seconds` of phone time. */
    standStill(seconds, speed = 0) {
      const clock = vi.spyOn(Date, 'now');
      act(() => {
        for (let i = 0; i <= seconds; i++) {
          clock.mockReturnValue((phoneClock += 1000));
          onFix({ lat: -6.38, lon: 106.83, speed });
        }
      });
      clock.mockRestore();
    },
  };
}
