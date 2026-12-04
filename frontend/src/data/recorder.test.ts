import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Reading } from '../domain/reading';
import type { Feed } from './feed';
import type { Fix, Geo } from './geolocation';
import { createRecorder } from './recorder';
import { createSimulator } from './simulator';
import { createStore } from './store';

const T0 = Date.UTC(2026, 11, 4, 0, 0);

function fakeGeo(allow = true) {
  let listener: { onFix: (fix: Fix) => void; onError: (denied: boolean) => void } | null = null;
  const geo: Geo = {
    watch: vi.fn((onFix, onError) => {
      listener = { onFix, onError };
      return () => {
        listener = null;
      };
    }),
    request: vi.fn(async () => allow),
  };
  return {
    geo,
    watching: () => listener !== null,
    fix: (speed: number | null, lat = -6.38214, lon = 106.83176) => listener?.onFix({ lat, lon, speed }),
    deny: () => listener?.onError(true),
  };
}

function setup({ feed = createSimulator(), gps = fakeGeo() }: { feed?: Feed; gps?: ReturnType<typeof fakeGeo> } = {}) {
  const store = createStore();
  const recorder = createRecorder({ store, feed, geolocation: gps.geo });
  return { store, recorder, gps };
}

/** Advance the clock second by second, optionally reporting a position each time. */
function pass(seconds: number, each?: () => void) {
  for (let i = 0; i < seconds; i++) {
    each?.();
    vi.advanceTimersByTime(1000);
  }
}

beforeEach(() => {
  // Leave setImmediate real: fake-indexeddb runs on it.
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.setSystemTime(T0);
  globalThis.indexedDB = new IDBFactory() as unknown as globalThis.IDBFactory;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('recording a shift', () => {
  it('collects, then shows a band per minute and logs it', async () => {
    const { recorder, store } = setup();
    const listener = vi.fn();
    recorder.subscribe(listener);
    await recorder.start();
    expect(recorder.getSnapshot()).toMatchObject({ status: 'running', current: null, simulated: true });

    pass(59);
    expect(recorder.getSnapshot().current).toBeNull();
    pass(1);
    expect(recorder.getSnapshot().current).toMatchObject({ t: T0, band: 'green' });
    expect(recorder.getSnapshot().latest).toMatchObject({ t: T0 + 60_000 });
    pass(120);
    expect(recorder.getSnapshot().minutes.map((m) => m.band)).toEqual(['green', 'yellow', 'red']);
    expect(recorder.getSnapshot().shift!.peak!.t).toBe(T0 + 120_000);
    expect(listener).toHaveBeenCalled();

    const id = await recorder.stop();
    const saved = await createStore().getShift(id!);
    expect(saved).toMatchObject({ startedAt: T0, endedAt: T0 + 180_000, simulated: true });
    expect(saved!.peak!.pm25).toBeGreaterThanOrEqual(55.5);
    const minutes = await store.getMinutes(id!);
    expect(minutes).toHaveLength(3);
    expect(minutes[2]!.pm25Raw).not.toBe(minutes[2]!.pm25);
    expect(recorder.getSnapshot()).toMatchObject({ status: 'idle', shift: null, minutes: [] });
    expect(vi.getTimerCount()).toBe(0);
  });

  it('keeps a long enough partial last minute and drops a short one', async () => {
    const { recorder, store } = setup();
    await recorder.start();
    pass(100); // 59 + 41 samples
    expect(await store.getMinutes((await recorder.stop())!)).toHaveLength(2);

    await recorder.start();
    pass(70); // 59 + 11 samples
    expect(await store.getMinutes((await recorder.stop())!)).toHaveLength(1);
  });

  it('keeps nothing from a shift with no full or half minute', async () => {
    const { recorder, store } = setup();
    await recorder.start();
    pass(20);
    expect(await recorder.stop()).toBeNull();
    expect(await store.listShifts()).toEqual([]);
  });

  it('ignores a second start', async () => {
    const { recorder, store } = setup();
    await Promise.all([recorder.start(), recorder.start()]);
    await recorder.start();
    expect(await store.listShifts()).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(1);
  });

  it('works on an accelerated clock', async () => {
    const { recorder, store } = setup({ feed: createSimulator({ speed: 60 }) });
    await recorder.start();
    vi.advanceTimersByTime(6000);
    const id = (await recorder.stop())!;
    expect((await store.getMinutes(id)).slice(0, 6).map((m) => m.band)).toEqual([
      'green',
      'yellow',
      'red',
      'red',
      'yellow',
      'green',
    ]);
    expect((await store.getShift(id))!.endedAt).toBe(T0 + 360_000);
  });

  it('drops the band after a data gap', async () => {
    let emit!: (reading: Reading) => void;
    const feed: Feed = { simulated: true, start: (onReading) => ((emit = onReading), () => {}) };
    const { recorder } = setup({ feed });
    await recorder.start();
    const at = (second: number) => emit({ t: T0 + second * 1000, pm25: 20, pm10: 30, temp: 30, rh: 70 });
    for (let s = 0; s <= 60; s++) at(s);
    expect(recorder.getSnapshot().current).not.toBeNull();
    at(179);
    expect(recorder.getSnapshot().current).toBeNull();
    expect(recorder.getSnapshot().minutes).toHaveLength(1);
  });
});

describe('location (F-12)', () => {
  it('never touches geolocation without consent', async () => {
    const { recorder, store, gps } = setup();
    await recorder.start();
    pass(60);
    const id = (await recorder.stop())!;
    expect(gps.geo.watch).not.toHaveBeenCalled();
    expect(gps.geo.request).not.toHaveBeenCalled();
    expect((await store.getMinutes(id))[0]).not.toHaveProperty('lat');
    expect((await store.getShift(id))!.peak).not.toHaveProperty('lat');
  });

  it('records position with consent, remembers consent, and stores no speed', async () => {
    const first = setup();
    expect(await first.recorder.setLocationConsent(true)).toBe(true);

    const { recorder, store, gps } = setup(); // reload
    await recorder.ready;
    expect(recorder.getSnapshot().location).toBe('on');
    await recorder.start();
    pass(60, () => gps.fix(8.25));
    const id = (await recorder.stop())!;
    expect(gps.watching()).toBe(false);
    const minutes = await store.getMinutes(id);
    expect(minutes[0]).toMatchObject({ lat: -6.38214, lon: 106.83176 });
    expect((await store.getShift(id))!.peak).toMatchObject({ lat: -6.38214, lon: 106.83176 });
    expect(JSON.stringify([minutes, await store.listShifts()])).not.toMatch(/speed|8\.25/);
  });

  it('does not reuse an old position', async () => {
    const { recorder, store, gps } = setup();
    await recorder.setLocationConsent(true);
    await recorder.start();
    gps.fix(8);
    pass(60); // that fix is a minute old when the later samples arrive
    pass(60);
    const minutes = await store.getMinutes((await recorder.stop())!);
    expect(minutes[0]).toHaveProperty('lat'); // taken while the fix was fresh
    expect(minutes[1]).not.toHaveProperty('lat');
  });

  it('stops at once when revoked, including the minute in progress', async () => {
    const { recorder, store, gps } = setup();
    await recorder.setLocationConsent(true);
    await recorder.start();
    pass(30, () => gps.fix(8));
    const revoked = recorder.setLocationConsent(false);
    expect(gps.watching()).toBe(false);
    await revoked;
    pass(30);
    const id = (await recorder.stop())!;
    expect((await store.getMinutes(id))[0]).not.toHaveProperty('lat');
    expect((await createStore().getConsent()).location.granted).toBe(false);
  });

  it('carries on without location when the browser refuses', async () => {
    const { recorder, store, gps } = setup({ gps: fakeGeo(false) });
    expect(await recorder.setLocationConsent(true)).toBe(false);
    expect(recorder.getSnapshot().location).toBe('denied');
    await recorder.start();
    pass(60);
    expect(gps.geo.watch).not.toHaveBeenCalled();
    expect(await store.getMinutes((await recorder.stop())!)).toHaveLength(1);
  });
});

describe('mask prompt in a running shift', () => {
  async function inRed(speed: number | null) {
    const kit = setup();
    await kit.recorder.setLocationConsent(true);
    await kit.recorder.start();
    pass(179, () => kit.gps.fix(8));
    pass(1, () => kit.gps.fix(speed)); // third minute (red) completes here
    return kit;
  }

  it('appears after 10 s stopped in red, once, and closes on one tap', async () => {
    const { recorder, gps } = await inRed(8);
    expect(recorder.getSnapshot().current!.band).toBe('red');
    pass(10, () => gps.fix(0));
    expect(recorder.getSnapshot().maskPrompt).toBe(false); // 9 s between first and last slow fix
    pass(1, () => gps.fix(0));
    expect(recorder.getSnapshot().maskPrompt).toBe(true);
    recorder.dismissPrompt();
    pass(60, () => gps.fix(0)); // still red
    expect(recorder.getSnapshot().maskPrompt).toBe(false);
  });

  it('hides when the rider moves', async () => {
    const { recorder, gps } = await inRed(0);
    pass(11, () => gps.fix(0));
    expect(recorder.getSnapshot().maskPrompt).toBe(true);
    gps.fix(3);
    expect(recorder.getSnapshot().maskPrompt).toBe(false);
  });

  it('never appears with null speed or after denial', async () => {
    const { recorder, gps } = await inRed(null);
    pass(30, () => gps.fix(null));
    expect(recorder.getSnapshot().maskPrompt).toBe(false);
    pass(5, () => gps.fix(0));
    gps.deny();
    pass(20);
    expect(recorder.getSnapshot()).toMatchObject({ maskPrompt: false, location: 'denied' });
  });

  it('does not repeat in the same episode after location is toggled', async () => {
    const { recorder, gps } = await inRed(8);
    pass(11, () => gps.fix(0));
    expect(recorder.getSnapshot().maskPrompt).toBe(true);
    await recorder.setLocationConsent(false);
    expect(recorder.getSnapshot().maskPrompt).toBe(false);
    await recorder.setLocationConsent(true);
    pass(20, () => gps.fix(0));
    expect(recorder.getSnapshot().maskPrompt).toBe(false);
  });
});

describe('app closed mid-shift', () => {
  it('ends the shift at its last saved minute on the next open', async () => {
    const killed = setup();
    await killed.recorder.start();
    const { id } = killed.recorder.getSnapshot().shift!;
    pass(150); // two minutes saved, a third in progress
    await killed.store.flush();
    vi.clearAllTimers(); // the process is gone
    vi.setSystemTime(T0 + 3_600_000);

    const { recorder, store } = setup();
    expect(await recorder.ready).toEqual([id]);
    expect(await store.getShift(id)).toMatchObject({ endedAt: T0 + 120_000, peak: { t: T0 + 60_000 } });
    expect(await store.getMinutes(id)).toHaveLength(2);
    expect(recorder.getSnapshot().status).toBe('idle');
  });

  it('removes a shift that never got a minute', async () => {
    const killed = setup();
    await killed.recorder.start();
    pass(10);
    await killed.store.flush();
    vi.clearAllTimers();

    const { recorder, store } = setup();
    expect(await recorder.ready).toEqual([]);
    expect(await store.listShifts()).toEqual([]);
  });
});

describe('storage trouble during a shift', () => {
  it('keeps recording, reports it, and saves later', async () => {
    const { recorder, store } = setup();
    await recorder.start();
    const original = IDBObjectStore.prototype.put;
    const broken = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name === 'minutes') throw new DOMException('full', 'QuotaExceededError');
      return original.apply(this, args);
    });
    pass(120);
    await store.listShifts(); // wait for queued writes
    await vi.waitFor(() => expect(recorder.getSnapshot().saveFailed).toBe(true));
    expect(recorder.getSnapshot()).toMatchObject({ status: 'running' });
    expect(recorder.getSnapshot().minutes).toHaveLength(2);
    const id = (await recorder.stop())!;
    expect(await store.getMinutes(id)).toHaveLength(2); // still readable for the summary

    broken.mockRestore();
    expect(await recorder.retrySave()).toBe(true);
    expect(recorder.getSnapshot().saveFailed).toBe(false);
    expect(await createStore().getMinutes(id)).toHaveLength(2);
  });

  it('runs a whole shift without IndexedDB', async () => {
    // @ts-expect-error simulating a browser without IndexedDB
    delete globalThis.indexedDB;
    const { recorder, store } = setup();
    await recorder.start();
    pass(60);
    const id = (await recorder.stop())!;
    expect(await store.getMinutes(id)).toHaveLength(1);
    expect(recorder.getSnapshot().saveFailed).toBe(true);
  });
});

describe('delete (F-15)', () => {
  it('stops the running shift so it is not written back', async () => {
    const { recorder, store } = setup();
    await recorder.setLocationConsent(true);
    await recorder.start();
    pass(60);
    await recorder.deleteShift(recorder.getSnapshot().shift!.id);
    pass(120);
    expect(recorder.getSnapshot().status).toBe('idle');
    expect(await store.listShifts()).toEqual([]);

    await recorder.start();
    pass(60);
    await recorder.deleteAll();
    pass(120);
    expect(recorder.getSnapshot()).toMatchObject({ status: 'idle', location: 'off' });
    expect(await createStore().listShifts()).toEqual([]);
    expect((await createStore().getConsent()).location.granted).toBe(false);
  });
});
