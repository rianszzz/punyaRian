import { createAverager, isDataGap, minuteEnd } from '../domain/average';
import { initialMaskCheck, maskCheck } from '../domain/maskCheck';

import { peakOf } from '../domain/summary';

/**
 * `minutes` are the completed ones. `current` sets the band on screen and is null while collecting.
 * location 'off' is no consent, 'denied' is the browser refusing.
 * @typedef {{ status: 'idle' | 'running', simulated: boolean, shift: import('./store').Shift | null,
 *   minutes: import('../domain/average').Minute[], current: import('../domain/average').Minute | null,
 *   latest: import('../domain/reading').Reading | null, location: 'off' | 'on' | 'denied',
 *   maskPrompt: boolean }} Snapshot
 */
/**
 * listShifts, getShift and getMinutes wait for recovery, then behave like the store's. deleteShift and
 * deleteAll reject if the delete did not happen.
 * @typedef {ReturnType<typeof createRecorder>} Recorder
 */

/** An older fix says nothing about where the rider is now. */
const LOCATION_MAX_AGE_MS = 15_000;

/**
 * A shift cut off by closing the app is ended at its last saved minute, not resumed.
 * One without a single minute is removed. Returns the ids of the shifts it ended.
 */
async function endUnfinished(store) {
  const ended = [];
  for (const shift of await store.listShifts()) {
    if (shift.endedAt !== null) continue;
    const minutes = await store.getMinutes(shift.id);
    const last = minutes.at(-1);
    if (!last) {
      await store.deleteShift(shift.id);
      continue;
    }
    await store.saveShift({ ...shift, endedAt: minuteEnd(last), peak: peakOf(minutes) });
    ended.push(shift.id);
  }
  return ended;
}

const idle = { status: 'idle', shift: null, minutes: [], current: null, latest: null, maskPrompt: false };

/**
 * feed -> correction -> minute average -> band -> storage. Create one per app.
 * @param {{ store: import('./store').Store, feed: import('./feed').Feed,
 *   geolocation: import('./geolocation').Geo }} sources
 */
export function createRecorder({ store, feed, geolocation }) {
  let snapshot = { ...idle, minutes: [], simulated: feed.simulated, location: 'off' };
  const listeners = new Set();
  let averager = createAverager(0);
  let mask = initialMaskCheck;
  let fix = null;
  let stopFeed = null;
  let stopWatch = null;
  let starting = false;
  let consentChanges = 0;

  function set(patch) {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  }
  const now = () => feed.now?.() ?? Date.now();

  function applyMask(event) {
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

  function addMinute(minute) {
    if (!snapshot.shift) return;
    const minutes = [...snapshot.minutes, minute];
    const shift = { ...snapshot.shift, peak: peakOf(minutes) };
    set({ minutes, shift, current: minute });
    void store.saveShift(shift, minute);
  }

  function onReading(reading) {
    if (snapshot.status !== 'running') return;
    const here = fix && Date.now() - fix.at <= LOCATION_MAX_AGE_MS ? { lat: fix.lat, lon: fix.lon } : null;
    const minute = averager.add({ ...reading, ...here });
    if (minute) addMinute(minute);
    // After a data gap the old band no longer describes the air.
    const stale = snapshot.current && isDataGap(snapshot.current.t, reading.t);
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
    return ended;
  })();

  return {
    ready,
    /** @returns {Snapshot} */
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Shift reads wait for recovery, so a shift cut off last time is ended or removed first. */
    listShifts: () => ready.then(() => store.listShifts()),
    getShift: (id) => ready.then(() => store.getShift(id)),
    getMinutes: (shiftId) => ready.then(() => store.getMinutes(shiftId)),

    /** No login, no network (F-10). */
    async start() {
      if (starting || snapshot.status === 'running') return;
      starting = true;
      try {
        await ready;
        const startedAt = now();
        const shift = {
          id: `${startedAt.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
          startedAt,
          endedAt: null,
          simulated: feed.simulated,
          peak: null,
        };
        averager = createAverager(startedAt);
        set({ status: 'running', shift });
        void store.saveShift(shift);
        stopFeed = feed.start(onReading);
        watch();
      } finally {
        starting = false;
      }
    },

    /** Resolves with the shift id, or null if there was nothing to keep. */
    async stop() {
      if (snapshot.status !== 'running') return null;
      const endedAt = now();
      const last = averager.finish();
      if (last) addMinute(last);
      const { shift, minutes } = snapshot;
      halt();
      if (!shift) return null;
      if (minutes.length === 0) {
        await store.deleteShift(shift.id).catch(() => {}); // removed at next start otherwise
        return null;
      }
      await store.saveShift({ ...shift, endedAt });
      return shift.id;
    },

    dismissPrompt: () => applyMask({ type: 'dismiss' }),

    /** F-12. Resolves with whether location is now on. Revoking stops it at once. */
    async setLocationConsent(wanted) {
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
        applyMask({ type: 'locationOff' });
        set({ location: 'off' });
      }
      await store.setConsent('location', granted);
      return granted;
    },

    /** F-15. Use these rather than the store, so a running shift is stopped first. */
    async deleteShift(id) {
      await ready; // recovery must not write the shift back
      if (snapshot.shift?.id === id) halt();
      await store.deleteShift(id);
    },
    async deleteAll() {
      consentChanges++;
      await ready;
      halt();
      set({ location: 'off' });
      await store.clear();
    },
  };
}
