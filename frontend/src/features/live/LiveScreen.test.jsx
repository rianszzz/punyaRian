import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useParams } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { breakWrites, createFakes } from '../../test/fakes';
import { LiveScreen } from './LiveScreen';

const data = vi.hoisted(() => ({ current: null }));
vi.mock('../../data', () => ({ getData: () => data.current }));

let fakes;
beforeEach(() => void (data.current = fakes = createFakes()));
afterEach(() => vi.restoreAllMocks());

function Summary() {
  return <p>ringkasan {useParams().shiftId}</p>;
}

function renderLive() {
  render(
    <MemoryRouter>
      <Routes>
        <Route index element={<LiveScreen />} />
        <Route path="riwayat/:shiftId" element={<Summary />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function startShift() {
  fireEvent.click(screen.getByRole('button', { name: 'Mulai Shift' }));
  // The label changes before start() has finished; the button is disabled until then.
  const stop = await screen.findByRole('button', { name: 'Akhiri Shift' });
  await waitFor(() => expect(stop.disabled).toBe(false));
}

const heroTitle = () => screen.getByRole('heading', { level: 2 }).textContent;

describe('Pantau', () => {
  it('stands by with the simulation label', () => {
    renderLive();
    expect(heroTitle()).toBe('Belum ada shift aktif');
    expect(screen.getByText('DATA SIMULASI')).toBeTruthy();
    expect(screen.getByText('Nonaktif')).toBeTruthy();
  });

  it('collects during the first minute, without a band', async () => {
    renderLive();
    await startShift();
    fakes.readings(40, 20);
    expect(heroTitle()).toBe('Mengumpulkan data…');
    expect(screen.queryByRole('img', { name: /Hijau|Kuning|Merah/, hidden: true })).toBeNull();
    expect(screen.getByText('RH 70%')).toBeTruthy();
  });

  it.each([
    [20, '10,2', 'HIJAU', 'Paparan lebih rendah', 'Lanjutkan perjalanan'],
    [70, '36,4', 'KUNING', 'Paparan meningkat', 'Pastikan masker terpasang rapat'],
    [150, '78,3', 'MERAH', 'Paparan tinggi', 'Cek masker di titik berhenti aman'],
  ])('shows the band for raw %i with word, shape and copy', async (raw, value, word, title, action) => {
    renderLive();
    await startShift();
    fakes.readings(61, raw);
    expect(screen.getByText(value)).toBeTruthy();
    expect(screen.getByText(word)).toBeTruthy(); // never colour alone
    expect(screen.getByRole('img', { name: new RegExp(`^${word}$`, 'i'), hidden: true })).toBeTruthy(); // shape
    expect(heroTitle()).toBe(title);
    expect(screen.getByText(action)).toBeTruthy();
    expect(screen.getByText('PM10: 48 µg/m³')).toBeTruthy();
    expect(screen.getByRole('img', { name: `PM2.5 per menit, dari ${value} ke ${value} µg/m³` })).toBeTruthy();
    expect(screen.getByText('00:01')).toBeTruthy();
    expect(document.body.textContent.replaceAll(/berhenti aman/gi, '')).not.toMatch(/aman/i);
  });

  it('opens the summary of the shift it ends', async () => {
    renderLive();
    await startShift();
    fakes.readings(61, 20);
    const id = fakes.recorder.getSnapshot().shift.id;
    fireEvent.click(screen.getByRole('button', { name: 'Akhiri Shift' }));
    expect(await screen.findByText(`ringkasan ${id}`)).toBeTruthy();
  });

  it('says so when the shift was too short to keep', async () => {
    renderLive();
    await startShift();
    fireEvent.click(screen.getByRole('button', { name: 'Akhiri Shift' }));
    expect(await screen.findByText(/terlalu singkat/)).toBeTruthy();
    expect(heroTitle()).toBe('Belum ada shift aktif');
  });

  it('reports a failed save, and drops the notice once a retry succeeds', async () => {
    renderLive();
    await act(() => fakes.recorder.ready);
    const broken = breakWrites('shifts');
    await startShift();
    expect((await screen.findByRole('alert')).textContent).toContain('Belum tersimpan di HP');
    const retry = screen.getByRole('button', { name: 'Coba simpan lagi' });

    await act(async () => {
      fireEvent.click(retry);
      await fakes.store.listShifts(); // wait for queued writes
    });
    expect(screen.getByRole('alert')).toBeTruthy();

    broken.mockRestore();
    fireEvent.click(retry);
    await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  });
});
