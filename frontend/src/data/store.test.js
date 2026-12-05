import 'fake-indexeddb/auto';
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createStore } from './store';

const shift = (id, startedAt = 1000) => ({ id, startedAt, endedAt: null, simulated: true, peak: null });
const minute = (t) => ({ t, pm25Raw: 100, pm25: 52, pm10: 120, temp: 30, rh: 70, band: 'yellow' });

/** Every write of a minute fails as when the disk is full. */
function breakMinuteWrites() {
  const original = IDBObjectStore.prototype.put;
  return vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
    if (this.name === 'minutes') throw new DOMException('full', 'QuotaExceededError');
    return original.apply(this, args);
  });
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => vi.restoreAllMocks());

describe('store (F-11)', () => {
  it('survives a reload', async () => {
    const first = createStore();
    expect(await first.saveShift(shift('a'), minute(2000))).toBe(true);
    await first.saveShift(shift('a'), minute(1000));
    await first.setConsent('location', true);

    const reloaded = createStore();
    expect(await reloaded.listShifts()).toEqual([shift('a')]);
    expect((await reloaded.getMinutes('a')).map((m) => m.t)).toEqual([1000, 2000]);
    expect((await reloaded.getConsent()).location).toEqual({ granted: true, at: expect.any(Number) });
    expect((await reloaded.getConsent()).map).toEqual({ granted: false, at: null });
  });

  it('lists newest first and keeps minutes apart', async () => {
    const store = createStore();
    await store.saveShift(shift('old', 1), minute(10));
    await store.saveShift(shift('new', 2), minute(20));
    expect((await store.listShifts()).map((s) => s.id)).toEqual(['new', 'old']);
    expect((await store.getMinutes('old')).map((m) => m.t)).toEqual([10]);
    expect(await store.getShift('new')).toEqual(shift('new', 2));
    expect(await store.getShift('nope')).toBeUndefined();
  });
});

describe('delete (F-15)', () => {
  it('removes one shift with its minutes only', async () => {
    const store = createStore();
    await store.saveShift(shift('a'), minute(1));
    await store.saveShift(shift('ab'), minute(1));
    await store.deleteShift('a');

    const reloaded = createStore();
    expect((await reloaded.listShifts()).map((s) => s.id)).toEqual(['ab']);
    expect(await reloaded.getMinutes('a')).toEqual([]);
    expect(await reloaded.getMinutes('ab')).toHaveLength(1);
  });

  it('removes everything, consent included', async () => {
    const store = createStore();
    await store.saveShift(shift('a'), minute(1));
    await store.setConsent('map', true);
    await store.clear();

    const reloaded = createStore();
    expect(await reloaded.listShifts()).toEqual([]);
    expect(await reloaded.getMinutes('a')).toEqual([]);
    expect((await reloaded.getConsent()).map).toEqual({ granted: false, at: null });
  });

  it('is not undone by a write queued before it', async () => {
    const store = createStore();
    void store.saveShift(shift('a'), minute(1));
    await store.deleteShift('a');
    expect(await store.listShifts()).toEqual([]);
  });
});

describe('when storage fails', () => {
  it('keeps the data in memory and writes it on a later try', async () => {
    const store = createStore();
    await store.saveShift(shift('a'));
    const broken = breakMinuteWrites();

    expect(await store.saveShift(shift('a'), minute(1))).toBe(false);
    expect(await store.saveShift({ ...shift('a'), endedAt: 9 }, minute(2))).toBe(false);
    expect(store.unsaved()).toBe(true);
    expect((await store.getMinutes('a')).map((m) => m.t)).toEqual([1, 2]);
    expect((await store.getShift('a')).endedAt).toBe(9);
    // the failed transaction wrote nothing, so shift and minutes stay consistent
    expect((await createStore().getShift('a')).endedAt).toBeNull();

    broken.mockRestore();
    expect(await store.flush()).toBe(true);
    expect(store.unsaved()).toBe(false);
    expect(await createStore().getMinutes('a')).toHaveLength(2);
    expect((await createStore().getShift('a')).endedAt).toBe(9);
  });

  it('keeps the data when the commit itself fails', async () => {
    const store = createStore();
    const original = IDBObjectStore.prototype.put;
    const aborting = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
      const request = original.apply(this, args);
      if (this.name === 'minutes') this.transaction.abort(); // the put was accepted, then the transaction fails
      return request;
    });

    expect(await store.saveShift(shift('a'), minute(1))).toBe(false);
    expect(store.unsaved()).toBe(true);

    aborting.mockRestore();
    expect(await store.flush()).toBe(true);
    expect(await createStore().getMinutes('a')).toHaveLength(1);
  });

  it('reports unsaved only between operations, to its subscribers', async () => {
    const store = createStore();
    const seen = [];
    store.subscribe(() => seen.push(store.unsaved()));

    const during = [];
    const original = IDBObjectStore.prototype.put;
    const watched = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (...args) {
      during.push(store.unsaved());
      return original.apply(this, args);
    });
    await store.saveShift(shift('a'), minute(1));
    watched.mockRestore();
    expect(during).toEqual([false, false]); // a write in progress is not a failure
    expect(seen).toEqual([]);

    const broken = breakMinuteWrites();
    await store.saveShift(shift('a'), minute(2));
    broken.mockRestore();
    await store.flush();
    expect(seen).toEqual([true, false]);
  });

  it('still saves a consent change while a shift cannot be written', async () => {
    const store = createStore();
    breakMinuteWrites();
    await store.saveShift(shift('a'), minute(1));
    expect(await store.setConsent('location', false)).toBe(true);
    expect((await createStore().getConsent()).location.at).not.toBeNull();
  });

  it('works from memory without IndexedDB and says so', async () => {
    // simulating a browser without IndexedDB
    delete globalThis.indexedDB;
    const store = createStore();
    await expect(store.listShifts()).rejects.toThrow(); // not an empty history
    expect(await store.saveShift(shift('a'), minute(1))).toBe(false);
    expect(await store.listShifts()).toEqual([shift('a')]);
    expect(await store.getMinutes('a')).toHaveLength(1);
    expect(await store.setConsent('location', true)).toBe(false);
    expect((await store.getConsent()).location.granted).toBe(true);
    await expect(store.deleteShift('a')).rejects.toThrow();
    await expect(store.clear()).rejects.toThrow();
    // A failed delete keeps what was never saved, and keeps saying so.
    expect(await store.listShifts()).toEqual([shift('a')]);
    expect((await store.getConsent()).location.granted).toBe(true);
    expect(store.unsaved()).toBe(true);
  });

  it('treats unreadable consent as not granted', async () => {
    // simulating a browser without IndexedDB
    delete globalThis.indexedDB;
    expect((await createStore().getConsent()).location.granted).toBe(false);
  });
});
