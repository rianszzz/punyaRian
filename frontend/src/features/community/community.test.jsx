import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fakeApi, ME, unauthorized } from '../../test/api';
import { createFakes } from '../../test/fakes';
import { CommunityScreen } from './CommunityScreen';
import { CoordinatorScreen } from './CoordinatorScreen';
import { ShareScreen } from './ShareScreen';

const data = vi.hoisted(() => ({ current: null }));
vi.mock('../../data', () => ({ getData: () => data.current }));

let fakes;
beforeEach(() => void (data.current = fakes = createFakes()));
afterEach(() => vi.unstubAllGlobals());

const show = (element, path = '/') => render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>);
const button = (name) => screen.getByRole('button', { name });

const code = 'ABCDEFGH23';
const coordinator = { ...ME, coordinated: [{ id: 'b1', name: 'Basecamp Contoh', inviteCode: code }] };

describe('community, logged out', () => {
  it('explains that login is optional and offers Google; no join or create yet', async () => {
    fakeApi({ 'GET /api/me': unauthorized });
    show(<CommunityScreen />);
    expect(await screen.findByRole('button', { name: 'Masuk dengan Google' })).toBeTruthy();
    expect(document.body.textContent).toContain('Pantau tetap jalan tanpa akun');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByText('DATA SIMULASI')).toBeTruthy();
  });

  it('says when the server is unreachable, and tries again', async () => {
    const api = fakeApi({ 'GET /api/me': 'offline' });
    show(<CommunityScreen />);
    expect((await screen.findByRole('alert')).textContent).toContain('Server tidak bisa dihubungi');
    api.routes['GET /api/me'] = [200, ME];
    fireEvent.click(button('Coba lagi'));
    expect(await screen.findByText('budi@example.com')).toBeTruthy();
  });

  it('reports a failed or cancelled login', async () => {
    fakeApi({ 'GET /api/me': unauthorized, 'POST /api/auth/sign-in/social': 'offline' });
    show(<CommunityScreen />, '/komunitas?error=access_denied');
    expect((await screen.findByRole('alert')).textContent).toContain('Login Google tidak selesai');
    await act(async () => void fireEvent.click(button('Masuk dengan Google')));
    expect(screen.getByRole('alert').textContent).toContain('Server tidak bisa dihubungi');
    expect(button('Masuk dengan Google').disabled).toBe(false);
  });
});

describe('community, logged in', () => {
  it('joins with a code and says when the code is wrong', async () => {
    const api = fakeApi({
      'GET /api/me': [200, { ...ME, memberships: [] }],
      'POST /api/basecamps/join': [404, { error: { code: 'invalid_code', message: 'Invite code not found' } }],
    });
    show(<CommunityScreen />);
    const input = await screen.findByLabelText('Kode undangan');
    fireEvent.change(input, { target: { value: ' abcd ' } });
    fireEvent.click(button('Gabung'));
    expect((await screen.findByRole('alert')).textContent).toContain('Kode undangan tidak ditemukan');

    api.routes['POST /api/basecamps/join'] = [200, ME.memberships[0]];
    api.routes['GET /api/me'] = [200, ME];
    fireEvent.click(button('Gabung'));
    expect(await screen.findByText('Kamu bergabung dengan Basecamp Contoh.')).toBeTruthy();
    expect(await screen.findByRole('link', { name: 'Bagikan ringkasan' })).toBeTruthy();
    expect(api.calls.find((c) => c.key === 'POST /api/basecamps/join').body).toEqual({ inviteCode: 'abcd' });
  });

  it('creates a basecamp, then shows its code and the dashboard to the coordinator', async () => {
    const api = fakeApi({
      'GET /api/me': [200, { ...ME, memberships: [] }],
      'POST /api/basecamps': [201, coordinator.coordinated[0]],
      'POST /api/basecamps/join': [200, ME.memberships[0]],
    });
    show(<CommunityScreen />);
    fireEvent.change(await screen.findByLabelText('Nama basecamp'), { target: { value: ' Basecamp Contoh ' } });
    expect(screen.queryByText(code)).toBeNull();
    api.routes['GET /api/me'] = [200, { ...coordinator, memberships: [] }];
    fireEvent.click(button('Buat Basecamp Baru'));
    expect(await screen.findByRole('link', { name: 'Buka dasbor' })).toBeTruthy();
    expect(screen.getAllByText(code).length).toBeGreaterThan(0);
    expect(api.calls.find((c) => c.key === 'POST /api/basecamps').body).toEqual({ name: 'Basecamp Contoh' });

    // The coordinator is not a contributor until joining.
    api.routes['GET /api/me'] = [200, coordinator];
    fireEvent.click(button('Ikut berbagi sebagai anggota'));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Ikut berbagi sebagai anggota' })).toBeNull());
    expect(api.calls.find((c) => c.key === 'POST /api/basecamps/join').body).toEqual({ inviteCode: code });
  });
});

const MINUTE = 60_000;
async function saveShift(minutes, id = 'shift-1') {
  await fakes.recorder.ready;
  const start = Date.now() - 3_600_000;
  const shift = { id, startedAt: start, endedAt: start + 30 * MINUTE, simulated: true, peak: null };
  await fakes.store.saveShift(shift);
  for (const [i, extra] of minutes.entries()) {
    await fakes.store.saveShift(shift, {
      t: start + i * MINUTE,
      pm25Raw: 20,
      pm25: 10,
      pm10: 30,
      temp: 31,
      rh: 70,
      band: 'green',
      ...extra,
    });
  }
}
const here = { lat: -6.3712, lon: 106.8341 };
const agree = () => screen.getByRole('checkbox');

describe('share', () => {
  it('shows exactly what is sent, sends only after consent, and records it', async () => {
    await saveShift([{ ...here }, { ...here, band: 'red' }, { band: 'yellow' }]);
    const api = fakeApi({ 'GET /api/me': [200, ME], 'POST /api/contributions': [200, { accepted: 1 }] });
    show(<ShareScreen />);
    const send = await screen.findByRole('button', { name: /Setuju & Kirim/ });
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows[0].textContent).toContain('-6.37,106.83');
    expect(document.body.textContent).toContain('1 menit tanpa lokasi tidak ikut.');
    for (const text of [
      'Pseudonim, bukan anonim.',
      'minimal 3 kontributor',
      'tidak dihapus otomatis',
      'tag yang sama dipakai di semua basecamp',
      'DATA SIMULASI, bukan hasil pengukuran',
    ]) {
      expect(document.body.textContent).toContain(text);
    }
    const shown = JSON.parse(document.querySelector('pre').textContent);

    expect(agree().checked).toBe(false);
    expect(send.disabled).toBe(true);
    fireEvent.click(send);
    expect(api.keys()).not.toContain('POST /api/contributions');
    expect((await fakes.store.getConsent()).share.granted).toBe(false);

    fireEvent.click(agree());
    fireEvent.click(send);
    expect(await screen.findByText(/Terkirim: 1 baris diterima Basecamp Contoh/)).toBeTruthy();
    const sent = api.calls.find((c) => c.key === 'POST /api/contributions').body;
    expect(sent).toEqual(shown);
    expect(sent.items).toHaveLength(rows.length);
    expect(Object.keys(sent.items[0]).sort()).toEqual(['areaCell', 'band', 'day', 'hour']);
    expect((await fakes.store.getConsent()).share.granted).toBe(true);
  });

  it('keeps nothing queued after a failure and retries on request', async () => {
    await saveShift([{ ...here }]);
    const api = fakeApi({ 'GET /api/me': [200, ME], 'POST /api/contributions': 'offline' });
    show(<ShareScreen />);
    await screen.findByRole('button', { name: /Setuju & Kirim/ });
    fireEvent.click(agree());
    fireEvent.click(button(/Setuju & Kirim/));
    expect((await screen.findByRole('alert')).textContent).toContain('Belum terkirim.');
    expect(api.keys().filter((k) => k === 'POST /api/contributions')).toHaveLength(1);
    // The approval stays on record: part of an upload can reach the server even when it fails.
    expect((await fakes.store.getConsent()).share.granted).toBe(true);

    api.routes['POST /api/contributions'] = [200, { accepted: 1 }];
    fireEvent.click(button('Coba kirim lagi'));
    expect(await screen.findByText(/Terkirim: 1 baris/)).toBeTruthy();
  });

  it('has nothing to send without location', async () => {
    await saveShift([{}, {}]);
    fakeApi({ 'GET /api/me': [200, ME] });
    show(<ShareScreen />);
    expect(await screen.findByText('Tidak ada yang bisa dibagikan dari shift ini.')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('previews on the phone without login, but cannot send', async () => {
    await saveShift([{ ...here }]);
    const api = fakeApi({ 'GET /api/me': unauthorized });
    show(<ShareScreen />);
    expect(await screen.findByRole('button', { name: 'Masuk dengan Google' })).toBeTruthy();
    expect(await screen.findByRole('table')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
    expect(api.keys()).toEqual(['GET /api/me']);
  });

  it('asks a signed-in non-member for the code first', async () => {
    await saveShift([{ ...here }]);
    fakeApi({ 'GET /api/me': [200, { ...ME, memberships: [] }] });
    show(<ShareScreen />);
    expect(await screen.findByLabelText('Kode undangan')).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });
});

const summary = {
  basecamp: { id: 'b1', name: 'Basecamp Contoh' },
  minContributors: 3,
  from: '2026-11-04',
  to: '2026-12-04',
  cells: [
    { day: '2026-12-03', hour: 7, areaCell: '-6.38,106.83', contributors: 5, bands: { green: 1, yellow: 1, red: 3 } },
    { day: '2026-12-03', hour: 9, areaCell: '-6.38,106.83', contributors: 3, bands: { green: 3, yellow: 0, red: 0 } },
    { day: '2026-12-03', hour: 8, areaCell: '-6.37,106.84', contributors: 4, bands: { green: 0, yellow: 4, red: 0 } },
    { day: '2026-12-02', hour: 6, areaCell: '-6.36,106.81', contributors: 3, bands: { green: 3, yellow: 0, red: 0 } },
  ],
};

describe('coordinator', () => {
  it('shows hour by area for a day, with gaps as not enough data and no summed people', async () => {
    fakeApi({ 'GET /api/me': [200, coordinator], 'GET /api/basecamps/b1/summary': [200, summary] });
    show(<CoordinatorScreen />);
    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.textContent),
    ).toEqual(['Area', '07.00 WIB', '08.00 WIB', '09.00 WIB']);
    const [, areaA, areaB] = within(table).getAllByRole('row');
    expect(areaA.textContent).toContain('MMerah, 5 kontributor: Hijau 1, Kuning 1, Merah 3');
    expect(areaA.textContent).toContain('—data belum cukup');
    expect(areaB.textContent).toContain('KKuning, 4 kontributor');
    expect(document.body.textContent).toContain('3–5 kontributor per jam');
    expect(document.body.textContent).not.toContain('8 kontributor'); // 5 + 3
    expect(screen.getByText('DATA SIMULASI')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Hari (WIB)'), { target: { value: '2026-12-02' } });
    expect(document.body.textContent).toContain('Area A • -6.36,106.81');
    expect(document.body.textContent).not.toContain('-6.38,106.83');
  });

  it('says when there is not enough data at all', async () => {
    fakeApi({ 'GET /api/me': [200, coordinator], 'GET /api/basecamps/b1/summary': [200, { ...summary, cells: [] }] });
    show(<CoordinatorScreen />);
    expect(await screen.findByText('Data belum cukup.')).toBeTruthy();
  });

  it('offers a retry when the summary fails', async () => {
    const api = fakeApi({ 'GET /api/me': [200, coordinator], 'GET /api/basecamps/b1/summary': 'offline' });
    show(<CoordinatorScreen />);
    expect((await screen.findByRole('alert')).textContent).toContain('Server tidak bisa dihubungi');
    api.routes['GET /api/basecamps/b1/summary'] = [200, summary];
    fireEvent.click(button('Coba lagi'));
    expect(await screen.findByRole('table')).toBeTruthy();
  });

  it('switches basecamp, and says when it is gone', async () => {
    const second = { id: 'b2', name: 'Basecamp Dua', inviteCode: 'HGFEDCBA32' };
    const api = fakeApi({
      'GET /api/me': [200, { ...ME, coordinated: [...coordinator.coordinated, second] }],
      'GET /api/basecamps/b1/summary': [200, summary],
      'GET /api/basecamps/b2/summary': [200, { ...summary, basecamp: second, cells: [summary.cells.at(-1)] }],
    });
    show(<CoordinatorScreen />);
    await screen.findByRole('table');
    fireEvent.change(screen.getByLabelText('Basecamp'), { target: { value: 'b2' } });
    await waitFor(() => expect(document.body.textContent).toContain('Area A • -6.36,106.81'));
    expect(document.body.textContent).not.toContain('-6.38,106.83');
    expect(screen.getByText(second.inviteCode)).toBeTruthy();

    api.routes['GET /api/basecamps/b2/summary'] = [404, { error: { code: 'not_found' } }];
    fireEvent.click(button('Muat ulang'));
    expect((await screen.findByRole('alert')).textContent).toContain('Basecamp tidak ditemukan.');
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('asks for nothing when the user coordinates no basecamp', async () => {
    const api = fakeApi({ 'GET /api/me': [200, ME] });
    show(<CoordinatorScreen />);
    expect(await screen.findByText(/Kamu belum mengoordinasi basecamp/)).toBeTruthy();
    expect(api.keys()).toEqual(['GET /api/me']);
  });
});
