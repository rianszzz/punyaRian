import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Minute } from '../domain/average';
import type { Peak } from '../domain/summary';

export type Shift = {
  id: string;
  startedAt: number;
  /** null while the shift runs. */
  endedAt: number | null;
  simulated: boolean;
  peak: Peak | null;
};

export type ConsentKey = 'location' | 'share' | 'map';
/** `at` is when the choice was last made, null if never asked. */
export type Consent = Record<ConsentKey, { granted: boolean; at: number | null }>;

const noConsent = (): Consent => ({
  location: { granted: false, at: null },
  share: { granted: false, at: null },
  map: { granted: false, at: null },
});

interface Schema extends DBSchema {
  shifts: { key: string; value: Shift };
  minutes: { key: [string, number]; value: Minute & { shiftId: string } };
  consent: { key: string; value: Consent };
}

const minutesOf = (shiftId: string) => IDBKeyRange.bound([shiftId, -Infinity], [shiftId, Infinity]);

/**
 * IndexedDB on the phone (F-11, F-15). A failed write stays in memory, still readable,
 * and is retried on the next write or flush(). Deletes reject if they did not happen.
 */
export function createStore(name = 'breathsafe') {
  let connection: Promise<IDBPDatabase<Schema>> | null = null;
  const pending = new Map<string, { shift: Shift; minutes: Map<number, Minute> }>();
  let pendingConsent: Consent | null = null;
  let queue: Promise<unknown> = Promise.resolve();

  /** One operation at a time, so a delete cannot be undone by an earlier write. */
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => {});
    return result;
  }

  function db() {
    connection ??= (async () => {
      const opened = await openDB<Schema>(name, 1, {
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
    })().catch((error: unknown) => {
      connection = null; // try again next time
      throw error;
    });
    return connection;
  }

  async function write(): Promise<boolean> {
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
          tx.objectStore('shifts').put(entry.shift).catch(() => {});
          for (const minute of entry.minutes.values()) {
            tx.objectStore('minutes').put({ ...minute, shiftId }).catch(() => {});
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

  async function readConsent(): Promise<Consent> {
    if (pendingConsent) return pendingConsent;
    try {
      return (await (await db()).get('consent', 'consent')) ?? noConsent();
    } catch {
      return noConsent(); // unknown means not granted
    }
  }

  /** Stored rows; if storage cannot be read, only rethrow when memory has nothing either. */
  async function read<T>(query: (database: IDBPDatabase<Schema>) => Promise<T>, empty: T, inMemory: boolean) {
    try {
      return await query(await db());
    } catch (error) {
      if (inMemory) return empty;
      throw error;
    }
  }

  return {
    /** Resolves false if the data is only in memory for now. */
    saveShift(shift: Shift, minute?: Minute): Promise<boolean> {
      return serial(() => {
        const entry = pending.get(shift.id) ?? { shift, minutes: new Map<number, Minute>() };
        entry.shift = shift;
        if (minute) entry.minutes.set(minute.t, minute);
        pending.set(shift.id, entry);
        return write();
      });
    },
    flush: () => serial(write),
    /** True while something has not reached IndexedDB. */
    unsaved: () => pending.size > 0 || pendingConsent !== null,

    /** Newest first. */
    listShifts(): Promise<Shift[]> {
      return serial(async () => {
        const stored = await read((d) => d.getAll('shifts'), [], pending.size > 0);
        const all = new Map(stored.map((shift) => [shift.id, shift]));
        for (const [id, entry] of pending) all.set(id, entry.shift);
        return [...all.values()].sort((a, b) => b.startedAt - a.startedAt);
      });
    },
    getShift(id: string): Promise<Shift | undefined> {
      return serial(async () => pending.get(id)?.shift ?? (await read((d) => d.get('shifts', id), undefined, false)));
    },
    /** In time order. */
    getMinutes(shiftId: string): Promise<Minute[]> {
      return serial(async () => {
        const entry = pending.get(shiftId);
        const stored: Minute[] = await read((d) => d.getAll('minutes', minutesOf(shiftId)), [], !!entry);
        const all = new Map(stored.map((minute) => [minute.t, minute]));
        for (const [t, minute] of entry?.minutes ?? []) all.set(t, minute);
        return [...all.values()].sort((a, b) => a.t - b.t);
      });
    },

    deleteShift(id: string): Promise<void> {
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
    clear(): Promise<void> {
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

    getConsent: () => serial(readConsent),
    /** Resolves false if the choice could not be saved and will not survive a reload. */
    setConsent(key: ConsentKey, granted: boolean): Promise<boolean> {
      return serial(async () => {
        pendingConsent = { ...(await readConsent()), [key]: { granted, at: Date.now() } };
        await write();
        return pendingConsent === null;
      });
    },
  };
}

export type Store = ReturnType<typeof createStore>;
