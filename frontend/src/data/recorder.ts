import { createAverager, MINUTE_MS, type Minute, type Position } from '../domain/average';
import { initialMaskCheck, maskCheck, type MaskEvent } from '../domain/maskCheck';
import type { Reading } from '../domain/reading';
import { peakOf } from '../domain/summary';
import type { Feed } from './feed';
import type { Geo } from './geolocation';
import type { Shift, Store } from './store';

/** An older fix says nothing about where the rider is now. */
const LOCATION_MAX_AGE_MS = 15_000;

export type Snapshot = {
  status: 'idle' | 'running';
  simulated: boolean;
  shift: Shift | null;
  /** Completed minutes of the running shift. */
  minutes: Minute[];
  /** The minute that sets the band on screen. null while running: collecting data. */
  current: Minute | null;
  latest: Reading | null;
  /** off: no consent. denied: the browser refuses. */
  location: 'off' | 'on' | 'denied';
  maskPrompt: boolean;
  /** Something is only in memory; closing the app now would lose it. */
  saveFailed: boolean;
};

/**
 * A shift cut off by closing the app is ended at its last saved minute, not resumed.
 * One without a single minute is removed. Returns the ids of the shifts it ended.
 */
async function endUnfinished(store: Store): Promise<string[]> {
  const ended: string[] = [];
  for (const shift of await store.listShifts()) {
    if (shift.endedAt !== null) continue;
    const minutes = await store.getMinutes(shift.id);
    const last = minutes.at(-1);
    if (!last) {
      await store.deleteShift(shift.id);
      continue;
    }
    await store.saveShift({ ...shift, endedAt: last.t + MINUTE_MS, peak: peakOf(minutes) });
    ended.push(shift.id);
  }
  return ended;
}

const idle = { status: 'idle', shift: null, minutes: [], current: null, latest: null, maskPrompt: false } as const;

/** feed -> correction -> minute average -> band -> storage. Create one per app. */
export function createRecorder({ store, feed, geolocation }: { store: Store; feed: Feed; geolocation: Geo }) {
  let snapshot: Snapshot = { ...idle, minutes: [], simulated: feed.simulated, location: 'off', saveFailed: false };
  const listeners = new Set<() => void>();
  let averager = createAverager(0);
  let mask = initialMaskCheck;
  let fix: (Position & { at: number }) | null = null;
  let stopFeed: (() => void) | null = null;
  let stopWatch: (() => void) | null = null;
  let starting = false;
  let consentChanges = 0;

  function set(patch: Partial<Snapshot>) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  }
  const now = () => feed.now?.() ?? Date.now();
  const syncSaveState = () => {
    if (snapshot.saveFailed !== store.unsaved()) set({ saveFailed: store.unsaved() });
  };
  const save = (shift: Shift, minute?: Minute) => store.saveShift(shift, minute).then(syncSaveState);

  function applyMask(event: MaskEvent) {
    mask = maskCheck(mask, event);
    if (mask.prompt !== snapshot.maskPrompt) set({ maskPrompt: mask.prompt });
  }

  function unwatch() {
    stopWatch?.();
    stopWatch = null;
    fix = null;
  }

  function watch() {
    if (stopWatch || snapshot.status !== 'running' || snapshot.location !== 'on') return;
    stopWatch = geolocation.watch(
      ({ lat, lon, speed }) => {
        if (snapshot.status !== 'running' || snapshot.location !== 'on') return;
        fix = { lat, lon, at: Date.now() };
        applyMask({ type: 'speed', speed, t: Date.now() });
      },
      (denied) => {
        fix = null;
        applyMask({ type: 'speed', speed: null, t: Date.now() });
        if (denied) set({ location: 'denied' });
      },
    );
  }

  function addMinute(minute: Minute) {
    if (!snapshot.shift) return;
    const minutes = [...snapshot.minutes, minute];
    const shift = { ...snapshot.shift, peak: peakOf(minutes) };
    set({ minutes, shift, current: minute });
    void save(shift, minute);
  }

  function onReading(reading: Reading) {
    if (snapshot.status !== 'running') return;
    const here = fix && Date.now() - fix.at <= LOCATION_MAX_AGE_MS ? { lat: fix.lat, lon: fix.lon } : null;
    const minute = averager.add({ ...reading, ...here });
    if (minute) addMinute(minute);
    // After a data gap the old band no longer describes the air.
    const stale = snapshot.current && reading.t >= snapshot.current.t + 2 * MINUTE_MS;
    set(stale ? { latest: reading, current: null } : { latest: reading });
    const band = snapshot.current?.band ?? null;
    if (band !== mask.band) applyMask({ type: 'band', band, t: Date.now() });
  }

  /** Stops the sources without writing anything. */
  function halt() {
    stopFeed?.();
    stopFeed = null;
    unwatch();
    mask = initialMaskCheck;
    set({ ...idle, minutes: [] });
  }

  /** Resolves with the shifts that were left open last time. start() waits for it. */
  const ready = (async () => {
    const ended = await endUnfinished(store).catch(() => []); // unreadable storage: leave as is
    const consent = await store.getConsent();
    if (consentChanges === 0 && consent.location.granted) set({ location: 'on' });
    syncSaveState();
    return ended;
  })();

  return {
    ready,
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** No login, no network (F-10). */
    async start(): Promise<void> {
      if (starting || snapshot.status === 'running') return;
      starting = true;
      try {
        await ready;
        const startedAt = now();
        const shift: Shift = {
          id: `${startedAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          startedAt,
          endedAt: null,
          simulated: feed.simulated,
          peak: null,
        };
        averager = createAverager(startedAt);
        set({ status: 'running', shift });
        void save(shift);
        stopFeed = feed.start(onReading);
        watch();
      } finally {
        starting = false;
      }
    },

    /** Resolves with the shift id, or null if there was nothing to keep. */
    async stop(): Promise<string | null> {
      if (snapshot.status !== 'running') return null;
      const endedAt = now();
      const last = averager.finish();
      if (last) addMinute(last);
      const { shift, minutes } = snapshot;
      halt();
      if (!shift) return null;
      if (minutes.length === 0) {
        await store.deleteShift(shift.id).catch(() => {}); // removed at next start otherwise
        syncSaveState();
        return null;
      }
      await save({ ...shift, endedAt });
      return shift.id;
    },

    dismissPrompt: () => applyMask({ type: 'dismiss' }),

    /** Try again to write what is only in memory. Resolves true if all of it is saved. */
    async retrySave(): Promise<boolean> {
      const saved = await store.flush();
      syncSaveState();
      return saved;
    },

    /** F-12. Resolves with whether location is now on. Revoking stops it at once. */
    async setLocationConsent(wanted: boolean): Promise<boolean> {
      const change = ++consentChanges;
      let granted = false;
      if (wanted) {
        granted = await geolocation.request();
        if (change !== consentChanges) return snapshot.location === 'on'; // superseded
        unwatch(); // a watch that was refused earlier is dead
        set({ location: granted ? 'on' : 'denied' });
        watch();
      } else {
        unwatch();
        averager.forgetLocation();
        mask = { ...initialMaskCheck, band: mask.band, reminded: mask.reminded };
        set({ location: 'off', maskPrompt: false });
      }
      await store.setConsent('location', granted);
      syncSaveState();
      return granted;
    },

    /** F-15. Use these rather than the store, so a running shift is stopped first. */
    async deleteShift(id: string): Promise<void> {
      await ready; // recovery must not write the shift back
      if (snapshot.shift?.id === id) halt();
      await store.deleteShift(id);
      syncSaveState();
    },
    async deleteAll(): Promise<void> {
      consentChanges++;
      await ready;
      halt();
      set({ location: 'off' });
      await store.clear();
      syncSaveState();
    },
  };
}

export type Recorder = ReturnType<typeof createRecorder>;
