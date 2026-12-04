import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getData } from '../../data';
import type { Shift } from '../../data/store';
import { MINUTE_MS, type Minute } from '../../domain/average';
import { bandOf } from '../../domain/bands';
import { duration } from './format';
import { HistoryScreen } from './HistoryScreen';
import { SummaryScreen } from './SummaryScreen';

const START = new Date().setHours(0, 5, 0, 0);
const AT = { lat: -6.38214, lon: 106.83176 };

async function seed(id: string, values: number[], located = true, startedAt = START) {
  const { store } = getData();
  const shift: Shift = { id, startedAt, endedAt: startedAt + values.length * MINUTE_MS, simulated: true, peak: null };
  await store.saveShift(shift);
  for (const [i, pm25] of values.entries()) {
    const minute: Minute = {
      t: startedAt + i * MINUTE_MS,
      pm25Raw: pm25,
      pm25,
      pm10: pm25,
      temp: 31,
      rh: 70,
      band: bandOf(pm25),
      // the second minute is another cell, so there is an Area A and an Area B
      ...(located ? { lat: AT.lat + (i === 1 ? 0 : 0.01), lon: AT.lon } : {}),
    };
    await store.saveShift(shift, minute);
  }
}

const at = (path: string) =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="riwayat" element={<HistoryScreen />} />
        <Route path="riwayat/:shiftId" element={<SummaryScreen />} />
      </Routes>
    </MemoryRouter>,
  );

/** Anything the browser would fetch from Google on its own. Links only act when tapped. */
const googleLoads = () => document.querySelectorAll('[src*="google"], link[href*="google"]');
const setOnline = (value: boolean) => {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(value);
  act(() => void window.dispatchEvent(new Event(value ? 'online' : 'offline')));
};
const showButton = () => screen.findByRole('button', { name: 'Tampilkan peta' });

beforeEach(async () => {
  await getData().recorder.deleteAll();
  vi.stubEnv('VITE_GOOGLE_MAPS_EMBED_KEY', 'test-key');
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('history', () => {
  it('is loading, then empty', async () => {
    at('/riwayat');
    expect(screen.getByText('Memuat riwayat…')).toBeTruthy();
    expect(await screen.findByText('Belum ada shift')).toBeTruthy();
  });

  it('shows a storage error and can retry', async () => {
    const list = vi.spyOn(getData().store, 'listShifts').mockRejectedValueOnce(new Error('blocked'));
    at('/riwayat');
    fireEvent.click(await screen.findByRole('button', { name: 'Coba lagi' }));
    expect(await screen.findByText('Belum ada shift')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('shows peak, coordinates, band proportion and the 7-day total', async () => {
    await seed('a', [10, 68.4, 30]);
    await seed('b', [12], false, START - 3 * 60 * MINUTE_MS);
    await seed('old', [12], false, START - 8 * 24 * 60 * MINUTE_MS);
    at('/riwayat');
    expect(await screen.findByText('2 Shift • 4m')).toBeTruthy();
    const [first, second] = screen.getAllByRole('article') as [HTMLElement, HTMLElement];
    expect(first.textContent).toContain('Puncak Merah • 68,4 µg/m³');
    expect(first.textContent).toContain('-6.38214, 106.83176');
    expect(within(first).getByRole('img', { name: /Hijau 1 menit, Kuning 1 menit, Merah 1 menit/ })).toBeTruthy();
    expect(within(first).getByRole('link', { name: /Lihat lokasi/ }).getAttribute('href')).toBe('/riwayat/a#lokasi');
    expect(second.textContent).toContain('Lokasi tidak direkam');
    expect(within(second).queryByRole('link', { name: /Lihat lokasi/ })).toBeNull();
  });

  it('deletes through the recorder only after confirmation', async () => {
    await seed('a', [10]);
    const remove = vi.spyOn(getData().recorder, 'deleteShift');
    at('/riwayat');
    fireEvent.click(await screen.findByRole('button', { name: /Hapus shift/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Batal' }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Hapus shift/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    expect(await screen.findByText('Belum ada shift')).toBeTruthy();
    expect(remove).toHaveBeenCalledWith('a');
    expect(await getData().store.listShifts()).toEqual([]);
  });

  it('keeps the shift and says so when deleting fails', async () => {
    await seed('a', [10]);
    vi.spyOn(getData().recorder, 'deleteShift').mockRejectedValue(new Error('full'));
    at('/riwayat');
    fireEvent.click(await screen.findByRole('button', { name: /Hapus shift/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hapus' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Gagal menghapus');
    expect(screen.getByRole('article')).toBeTruthy();
  });
});

describe('summary', () => {
  it('shows peak, chart alternative, durations, hotspots and actions', async () => {
    await seed('a', [10, 68.4, 30]);
    at('/riwayat/a');
    expect(await screen.findByRole('img', { name: /Puncak 68,4 µg\/m³ \(Merah\)/ })).toBeTruthy();
    expect(screen.getByText('Total 3 menit')).toBeTruthy();
    expect(screen.getByRole('table', { name: 'PM2.5 per menit' }).querySelectorAll('tbody tr')).toHaveLength(3);
    expect(screen.getByText(/^Area A • -6\.38\d\d, 106\.83\d\d$/)).toBeTruthy();
    expect(screen.getByText(/^Area B •/)).toBeTruthy();
    expect(screen.getByText('Rata-rata 68,4 µg/m³ • 1 mnt Merah')).toBeTruthy();
    expect(screen.getByText('-6.38214')).toBeTruthy();
    expect(screen.getByText('106.83176')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Bagikan' }).getAttribute('href')).toBe('/komunitas/bagikan');
    expect(screen.getByRole('link', { name: 'Selesai' })).toBeTruthy();
    const maps = screen.getByRole('link', { name: /Buka di Maps/ });
    expect(maps.getAttribute('href')).toBe('https://www.google.com/maps/search/?api=1&query=-6.38214,106.83176');
    expect(maps.getAttribute('target')).toBe('_blank');
    expect(maps.getAttribute('rel')).toBe('noopener noreferrer');
  });

  it('moves to the location card from "Lihat lokasi"', async () => {
    await seed('a', [10]);
    at('/riwayat/a#lokasi');
    await waitFor(() => expect(document.activeElement?.textContent).toBe('Lokasi puncak'));
  });

  it('says when location was not recorded, and offers no map', async () => {
    await seed('a', [40], false);
    at('/riwayat/a');
    expect(await screen.findByText('Lokasi tidak direkam')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tampilkan peta' })).toBeNull();
    expect(screen.queryByRole('link', { name: /Buka di Maps/ })).toBeNull();
    expect(screen.getByText(/hotspot tidak bisa dihitung/)).toBeTruthy();
  });

  it('handles a running shift without a full minute, and an unknown one', async () => {
    await getData().recorder.ready;
    await getData().store.saveShift({ id: 'run', startedAt: START, endedAt: null, simulated: true, peak: null });
    const view = at('/riwayat/run');
    expect(await screen.findByText(/Shift masih berjalan/)).toBeTruthy();
    expect(screen.getByText('Mengumpulkan data…')).toBeTruthy();
    view.unmount();
    at('/riwayat/nope');
    expect(await screen.findByText('Shift tidak ditemukan')).toBeTruthy();
  });
});

describe('map consent (F-18, NF-08)', () => {
  it('loads nothing from Google until the rider taps, remembers, and can be withdrawn', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    await seed('a', [10, 68.4]);
    const view = at('/riwayat/a');
    const button = await showButton();
    expect(googleLoads()).toHaveLength(0);
    expect(document.querySelector('iframe')).toBeNull();
    expect(screen.getByText(/mengirim koordinat ini ke Google/)).toBeTruthy();
    expect((await getData().store.getConsent()).map.granted).toBe(false);

    fireEvent.click(button);
    const frame = screen.getByTitle('Peta lokasi puncak');
    expect(frame.getAttribute('src')).toBe('https://www.google.com/maps/embed/v1/place?key=test-key&q=-6.38214,106.83176');
    expect(frame.getAttribute('referrerpolicy')).toBe('strict-origin-when-cross-origin');
    await waitFor(async () => expect((await getData().store.getConsent()).map.granted).toBe(true));

    view.unmount();
    at('/riwayat/a');
    expect(await screen.findByTitle('Peta lokasi puncak')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Matikan peta' }));
    expect(googleLoads()).toHaveLength(0);
    await waitFor(async () => expect((await getData().store.getConsent()).map.granted).toBe(false));
    expect(fetch).not.toHaveBeenCalled();
  });

  it('needs the internet', async () => {
    await seed('a', [10]);
    await getData().store.setConsent('map', true);
    at('/riwayat/a');
    await screen.findByTitle('Peta lokasi puncak');
    setOnline(false);
    expect(screen.getByText('Peta butuh internet')).toBeTruthy();
    expect(googleLoads()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Matikan peta' })).toBeTruthy();
    setOnline(true);
    expect(screen.getByTitle('Peta lokasi puncak')).toBeTruthy();
  });

  it('is honest without a key, even with a remembered consent', async () => {
    vi.stubEnv('VITE_GOOGLE_MAPS_EMBED_KEY', '');
    await seed('a', [10, 68.4]); // the peak minute is at AT
    await getData().store.setConsent('map', true);
    at('/riwayat/a');
    expect(await screen.findByText('Peta belum dikonfigurasi')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'Matikan peta' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tampilkan peta' })).toBeNull();
    expect(googleLoads()).toHaveLength(0);
    expect(screen.getByText('-6.38214')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Buka di Maps/ })).toBeTruthy();
  });

  it('warns when the choice cannot be saved', async () => {
    await seed('a', [10]);
    vi.spyOn(getData().store, 'setConsent').mockResolvedValue(false);
    at('/riwayat/a');
    fireEvent.click(await showButton());
    expect((await screen.findByRole('alert')).textContent).toContain('belum tersimpan');
  });
});

it('formats durations', () => {
  expect([duration(125 * MINUTE_MS), duration(35 * MINUTE_MS)]).toEqual(['2j 05m', '35m']);
});
