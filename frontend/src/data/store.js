import { openDB } from 'idb';

/**
 * endedAt is null while the shift runs.
 * @typedef {{ id: string, startedAt: number, endedAt: number | null, simulated: boolean,
 *   peak: import('../domain/summary').Peak | null }} Shift
 */
/**
 * `at` is when the choice was last made, null if never asked.
 * @typedef {Record<'location' | 'share' | 'map', { granted: boolean, at: number | null }>} Consent
 */
/**
 * saveShift, flush and setConsent never reject: they resolve false while something is only in memory.
 * deleteShift and clear reject if the delete did not happen. listShifts, getShift and getMinutes reject
 * only if storage cannot be read and memory has nothing to give. getConsent never rejects (unknown means
 * not granted). unsaved() changes only between operations, and subscribe() reports each change.
 * @typedef {ReturnType<typeof createStore>} Store
 */

const noConsent = () => ({
  location: { granted: false, at: null },
  share: { granted: false, at: null },
  map: { granted: false, at: null },
});

const minutesOf = (shiftId) => IDBKeyRange.bound([shiftId, -Infinity], [shiftId, Infinity]);

/**
 * IndexedDB on the phone (F-11, F-15). A failed write stays in memory, still readable,
 * and is retried on the next write or flush(). Deletes reject if they did not happen.
 */
export function createStore(name = 'breathsafe') {
  let connection = null;
  const pending = new Map();
  let pendingConsent = null;
  let queue = Promise.resolve();
  let unsaved = false;
  const listeners = new Set();

  /** Between operations only: a write still in progress is not "unsaved". */
  function settle() {
    const next = pending.size > 0 || pendingConsent !== null;
    if (next === unsaved) return;
    unsaved = next;
    listeners.forEach((listener) => listener());
  }

  /** One operation at a time, so a delete cannot be undone by an earlier write. */
  function serial(operation) {
    const result = queue.then(operation).finally(settle);
    queue = result.catch(() => {});
    return result;
  }

  function db() {
    connection ??= (async () => {
      const opened = await openDB(name, 1, {
        upgrade(database) {
          database.createObjectStore('shifts', { keyPath: 'id' });
          database.createObjectStore('minutes', { keyPath: ['shiftId', 't'] });
          database.createObjectStore('consent');
        },
        blocking() {
          opened.close();
          connection = null;
        },
        terminated() {
          connection = null;
        },
      });
      return opened;
    })().catch((error) => {
      connection = null; // try again next time
      throw error;
    });
    return connection;
  }

  async function write() {
    try {
      const database = await db();
      // Consent first: a revocation must not wait behind a shift that will not save.
      if (pendingConsent) {
        await database.put('consent', pendingConsent, 'consent');
        pendingConsent = null;
      }
      for (const [shiftId, entry] of pending) {
        const tx = database.transaction(['shifts', 'minutes'], 'readwrite');
        tx.done.catch(() => {}); // awaited below
        try {
          tx.objectStore('shifts')
            .put(entry.shift)
            .catch(() => {});
          for (const minute of entry.minutes.values()) {
            tx.objectStore('minutes')
              .put({ ...minute, shiftId })
              .catch(() => {});
          }
        } catch (error) {
          tx.abort();
          throw error;
        }
        await tx.done;
        pending.delete(shiftId);
      }
      return true;
    } catch {
      return false;
    }
  }

  async function readConsent() {
    if (pendingConsent) return pendingConsent;
    try {
      return (await (await db()).get('consent', 'consent')) ?? noConsent();
    } catch {
      return noConsent(); // unknown means not granted
    }
  }

  /** Stored rows; if storage cannot be read, only rethrow when memory has nothing either. */
  async function read(query, empty, inMemory) {
    try {
      return await query(await db());
    } catch (error) {
      if (inMemory) return empty;
      throw error;
    }
  }

  return {
    /**
     * Resolves false if the data is only in memory for now.
     * @param {Shift} shift
     * @param {import('../domain/average').Minute} [minute]
     */
    saveShift(shift, minute) {
      return serial(() => {
        const entry = pending.get(shift.id) ?? { shift, minutes: new Map() };
        entry.shift = shift;
        if (minute) entry.minutes.set(minute.t, minute);
        pending.set(shift.id, entry);
        return write();
      });
    },
    flush: () => serial(write),
    /** True while something has not reached IndexedDB: closing the app now would lose it. */
    unsaved: () => unsaved,
    /** Called when unsaved() changes. */
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** Newest first. @returns {Promise<Shift[]>} */
    listShifts() {
      return serial(async () => {
        const stored = await read((d) => d.getAll('shifts'), [], pending.size > 0);
        const all = new Map(stored.map((shift) => [shift.id, shift]));
        for (const [id, entry] of pending) all.set(id, entry.shift);
        return [...all.values()].sort((a, b) => b.startedAt - a.startedAt);
      });
    },
    /** @returns {Promise<Shift | undefined>} */
    getShift(id) {
      return serial(async () => pending.get(id)?.shift ?? (await read((d) => d.get('shifts', id), undefined, false)));
    },
    /** In time order. @returns {Promise<import('../domain/average').Minute[]>} */
    getMinutes(shiftId) {
      return serial(async () => {
        const entry = pending.get(shiftId);
        const stored = await read((d) => d.getAll('minutes', minutesOf(shiftId)), [], !!entry);
        const all = new Map(stored.map((minute) => [minute.t, minute]));
        for (const [t, minute] of entry?.minutes ?? []) all.set(t, minute);
        return [...all.values()].sort((a, b) => a.t - b.t);
      });
    },

    deleteShift(id) {
      return serial(async () => {
        pending.delete(id);
        const tx = (await db()).transaction(['shifts', 'minutes'], 'readwrite');
        await Promise.all([
          tx.objectStore('shifts').delete(id),
          tx.objectStore('minutes').delete(minutesOf(id)),
          tx.done,
        ]);
      });
    },
    /** Everything on this phone, consent included. */
    clear() {
      return serial(async () => {
        pending.clear();
        pendingConsent = null;
        const tx = (await db()).transaction(['shifts', 'minutes', 'consent'], 'readwrite');
        await Promise.all([
          tx.objectStore('shifts').clear(),
          tx.objectStore('minutes').clear(),
          tx.objectStore('consent').clear(),
          tx.done,
        ]);
      });
    },

    /** @returns {Promise<Consent>} */
    getConsent: () => serial(readConsent),
    /** Resolves false if the choice could not be saved and will not survive a reload. */
    setConsent(key, granted) {
      return serial(async () => {
        pendingConsent = { ...(await readConsent()), [key]: { granted, at: Date.now() } };
        await write();
        return pendingConsent === null;
      });
    },
  };
}
