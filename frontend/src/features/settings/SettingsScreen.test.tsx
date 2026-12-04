import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFakes, type Fakes } from '../../test/fakes';
import { SettingsScreen } from './SettingsScreen';

const data = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../../data', () => ({ getData: () => data.current }));

let fakes: Fakes;
beforeEach(() => void (data.current = fakes = createFakes()));

async function renderSettings() {
  await fakes.recorder.ready;
  await fakes.store.saveShift({ id: 'a', startedAt: 1, endedAt: 2, simulated: true, peak: null });
  render(
    <MemoryRouter>
      <SettingsScreen />
    </MemoryRouter>,
  );
  await screen.findByText('1 shift tersimpan');
}

const button = (name: string) => screen.getByRole('button', { name });
const toggle = () => screen.getByRole('switch', { name: 'Izin Lokasi' }) as HTMLInputElement;

describe('settings', () => {
  it('offers only the simulation as a data source', async () => {
    await renderSettings();
    expect((screen.getByRole('radio', { name: 'Simulasi' }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole('radio', { name: 'Bluetooth (Final Day)' }) as HTMLInputElement).disabled).toBe(true);
    expect(document.body.textContent).toContain('Tanpa pelacak. Peta Google hanya dimuat jika Anda memintanya.');
    expect(document.body.textContent).toContain('Belum tersedia.');
    expect(screen.queryByRole('button', { name: /Keluar|Hapus akun/ })).toBeNull();
  });

  it('grants and revokes location through the recorder', async () => {
    await renderSettings();
    const setConsent = vi.spyOn(fakes.recorder, 'setLocationConsent');
    await act(async () => void fireEvent.click(toggle()));
    await waitFor(() => expect(toggle().checked).toBe(true));
    await act(async () => void fireEvent.click(toggle()));
    await waitFor(() => expect(toggle().checked).toBe(false));
    expect(setConsent.mock.calls).toEqual([[true], [false]]);
  });

  it('shows a refusal by the browser', async () => {
    data.current = fakes = createFakes({ locationAllowed: false });
    await renderSettings();
    await act(async () => void fireEvent.click(toggle()));
    expect(await screen.findByText(/Ditolak browser/)).toBeTruthy();
    expect(toggle().checked).toBe(false);
  });

  it('withdraws map consent', async () => {
    await fakes.store.setConsent('map', true);
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Matikan peta' }));
    await waitFor(() => expect(screen.getByText('Belum diizinkan')).toBeTruthy());
    expect((await fakes.store.getConsent()).map.granted).toBe(false);
  });

  it('says when the withdrawal could not be saved', async () => {
    await fakes.store.setConsent('map', true);
    vi.spyOn(fakes.store, 'setConsent').mockResolvedValue(false);
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Matikan peta' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Belum tersimpan di HP');
  });

  it('deletes nothing until confirmed', async () => {
    await renderSettings();
    const deleteAll = vi.spyOn(fakes.recorder, 'deleteAll');
    fireEvent.click(button('Hapus Semua Data Lokal'));
    expect(document.activeElement).toBe(button('Batal'));
    fireEvent.click(button('Batal'));
    expect(document.activeElement).toBe(button('Hapus Semua Data Lokal'));
    fireEvent.click(button('Hapus Semua Data Lokal'));
    fireEvent.keyDown(button('Batal'), { key: 'Escape' });
    expect(screen.queryByRole('button', { name: 'Ya, hapus semua' })).toBeNull();
    expect(deleteAll).not.toHaveBeenCalled();
    expect(await fakes.store.listShifts()).toHaveLength(1);
  });

  it('deletes everything after confirmation, through the recorder', async () => {
    await renderSettings();
    const deleteAll = vi.spyOn(fakes.recorder, 'deleteAll');
    fireEvent.click(button('Hapus Semua Data Lokal'));
    fireEvent.click(button('Ya, hapus semua'));
    expect(await screen.findByText('Semua data lokal sudah dihapus.')).toBeTruthy();
    await screen.findByText('0 shift tersimpan');
    expect(deleteAll).toHaveBeenCalledOnce();
    expect(await fakes.store.listShifts()).toHaveLength(0);
  });

  it('reports a delete that failed', async () => {
    await renderSettings();
    vi.spyOn(fakes.recorder, 'deleteAll').mockRejectedValue(new Error('blocked'));
    fireEvent.click(button('Hapus Semua Data Lokal'));
    fireEvent.click(button('Ya, hapus semua'));
    expect((await screen.findByRole('alert')).textContent).toBe('Gagal menghapus data. Coba lagi.');
  });
});
