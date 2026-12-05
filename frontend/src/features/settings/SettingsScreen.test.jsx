import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRecorder } from '../../data/recorder';
import { createStore } from '../../data/store';
import { fakeApi, ME, unauthorized } from '../../test/api';
import { breakWrites, createFakes } from '../../test/fakes';
import { SettingsScreen } from './SettingsScreen';

const data = vi.hoisted(() => ({ current: null }));
vi.mock('../../data', () => ({ getData: () => data.current }));

let fakes;
beforeEach(() => {
  data.current = fakes = createFakes();
  fakeApi({ 'GET /api/me': 'offline' });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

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

const button = (name) => screen.getByRole('button', { name });
const toggle = () => screen.getByRole('switch', { name: 'Izin Lokasi' });

describe('settings', () => {
  it('does not count a shift that recovery is about to delete', async () => {
    const store = createStore('ui-test-recovery');
    await store.saveShift({ id: 'cut', startedAt: 1, endedAt: null, simulated: true, peak: null });
    const feed = { simulated: true, start: () => () => {} };
    data.current = { store, recorder: createRecorder({ store, feed, geolocation: fakes.geo }) };
    render(
      <MemoryRouter>
        <SettingsScreen />
      </MemoryRouter>,
    );
    expect(await screen.findByText(/shift tersimpan/)).toHaveProperty('textContent', '0 shift tersimpan');
  });

  it('offers only the simulation as a data source', async () => {
    await renderSettings();
    expect(screen.getByRole('radio', { name: 'Simulasi' }).checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Bluetooth (Final Day)' }).disabled).toBe(true);
    expect(document.body.textContent).toContain('Tanpa pelacak. Peta Google hanya dimuat jika Anda memintanya.');
    expect(await screen.findByText(/Server tidak bisa dihubungi/)).toBeTruthy();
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
    await renderSettings();
    breakWrites('consent');
    fireEvent.click(await screen.findByRole('button', { name: 'Matikan peta' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Belum tersimpan di HP');
  });

  it('drops the unsaved notice once everything is deleted', async () => {
    await fakes.store.setConsent('map', true);
    await renderSettings();
    breakWrites('consent');
    fireEvent.click(await screen.findByRole('button', { name: 'Matikan peta' }));
    await screen.findByText('Belum tersimpan di HP.');
    fireEvent.click(button('Hapus Semua Data Lokal'));
    fireEvent.click(button('Ya, hapus semua'));
    await screen.findByText('Semua data lokal sudah dihapus.');
    expect(screen.queryByText('Belum tersimpan di HP.')).toBeNull();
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

describe('account', () => {
  const coordinator = { ...ME, coordinated: [{ id: 'b1', name: 'Basecamp Contoh', inviteCode: 'ABCDEFGH23' }] };

  it('offers Google sign-in when signed out', async () => {
    fakeApi({ 'GET /api/me': unauthorized });
    await renderSettings();
    expect(await screen.findByRole('button', { name: 'Masuk dengan Google' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Keluar|Hapus akun|Tarik/ })).toBeNull();
  });

  it('shows the email and signs out', async () => {
    const api = fakeApi({ 'GET /api/me': [200, ME], 'POST /api/auth/sign-out': [200, { success: true }] });
    await renderSettings();
    expect(await screen.findByText('budi@example.com')).toBeTruthy();
    fireEvent.click(button('Keluar'));
    expect(await screen.findByText('Sudah keluar.')).toBeTruthy();
    expect(api.keys()).toContain('POST /api/auth/sign-out');
    expect(screen.queryByText('budi@example.com')).toBeNull();
  });

  it('withdraws contributions only after confirmation, and records it', async () => {
    const api = fakeApi({ 'GET /api/me': [200, ME], 'DELETE /api/contributions': 'offline' });
    await fakes.store.setConsent('share', true);
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: /Tarik persetujuan komunitas/ }));
    expect(document.activeElement).toBe(button('Batal'));
    fireEvent.click(button('Batal'));
    expect(api.keys()).not.toContain('DELETE /api/contributions');

    fireEvent.click(button(/Tarik persetujuan komunitas/));
    fireEvent.click(button('Ya, tarik kontribusi'));
    expect((await screen.findByRole('alert')).textContent).toContain('Kontribusi belum dihapus.');
    expect((await fakes.store.getConsent()).share.granted).toBe(true);

    api.routes['DELETE /api/contributions'] = [200, { deletedContributions: 4 }];
    fireEvent.click(await screen.findByRole('button', { name: /Tarik persetujuan komunitas/ }));
    fireEvent.click(button('Ya, tarik kontribusi'));
    expect(await screen.findByText('Kontribusimu dihapus dari server: 4 baris.')).toBeTruthy();
    expect((await fakes.store.getConsent()).share.granted).toBe(false);
  });

  it('says when the withdrawn share consent could not be saved', async () => {
    fakeApi({ 'GET /api/me': [200, ME], 'DELETE /api/contributions': [200, { deletedContributions: 4 }] });
    await fakes.store.setConsent('share', true);
    await renderSettings();
    const broken = breakWrites('consent');
    fireEvent.click(await screen.findByRole('button', { name: /Tarik persetujuan komunitas/ }));
    fireEvent.click(button('Ya, tarik kontribusi'));
    expect(await screen.findByText(/4 baris\. Pencabutan persetujuan belum tersimpan di HP\./)).toBeTruthy();
    // Once the retry saves it, the warning goes; what was deleted stays reported.
    broken.mockRestore();
    fireEvent.click(button('Coba simpan lagi'));
    await waitFor(() => expect(screen.queryByText(/belum tersimpan di HP/i)).toBeNull());
    expect(screen.getByText(/4 baris\./)).toBeTruthy();
  });

  it('warns a coordinator before deleting the account', async () => {
    const api = fakeApi({ 'GET /api/me': [200, coordinator], 'DELETE /api/me': [200, { deletedContributions: 2 }] });
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Hapus akun' }));
    expect(document.body.textContent).toContain(
      'Kamu koordinator Basecamp Contoh: basecamp itu ikut terhapus, termasuk kontribusi rider lain di dalamnya.',
    );
    expect(api.keys()).not.toContain('DELETE /api/me');
    fireEvent.click(button('Ya, hapus akun'));
    expect(await screen.findByText(/Akun dihapus, termasuk 2 baris kontribusimu/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Masuk dengan Google' })).toBeTruthy();
    expect(await fakes.store.listShifts()).toHaveLength(1);
  });

  it('shows an expired session as signed out', async () => {
    fakeApi({ 'GET /api/me': [200, ME], 'DELETE /api/me': unauthorized });
    await renderSettings();
    fireEvent.click(await screen.findByRole('button', { name: 'Hapus akun' }));
    fireEvent.click(button('Ya, hapus akun'));
    expect(await screen.findByText('Sesi sudah berakhir. Masuk lagi.')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Akun belum dihapus.');
  });
});
