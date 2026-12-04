import { useCallback, useEffect, useState } from 'react';
import { ArrowIcon, PinIcon, ShieldIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { useRecorder } from '../../ui/useRecorder';
import { DeleteData } from './DeleteData';
import './settings.css';

const LOCATION_STATUS = {
  on: 'Aktif • Bisa dicabut',
  off: 'Nonaktif • Shift tetap jalan',
  denied: 'Ditolak browser • Ubah di izin situs',
};

export function SettingsScreen() {
  const { snapshot, recorder, store } = useRecorder();
  const [asking, setAsking] = useState(false);
  const [map, setMap] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [error, setError] = useState('');
  const [shiftCount, setShiftCount] = useState<number | null>(null);

  // What only the store knows. Read again after deleting.
  const load = useCallback(() => {
    store.getConsent().then(
      (consent) => setMap(consent.map.granted),
      () => {},
    );
    store.listShifts().then(
      (shifts) => setShiftCount(shifts.length),
      () => setShiftCount(null),
    );
  }, [store]);
  useEffect(load, [load, snapshot.status]);

  async function toggleLocation(wanted: boolean) {
    setError('');
    setAsking(wanted);
    try {
      await recorder.setLocationConsent(wanted);
    } catch {
      setError('Pilihan lokasi gagal diubah. Coba lagi.');
    } finally {
      setAsking(false);
    }
  }

  async function withdrawMap() {
    setError('');
    try {
      const saved = await store.setConsent('map', false);
      setMap(false);
      setUnsaved(!saved);
    } catch {
      setError('Persetujuan peta gagal dicabut. Coba lagi.');
    }
  }

  return (
    <Screen title="Pengaturan" aside={<p className="settings-badge">PWA Offline</p>}>
      <div className="settings">
        <SaveFailed failed={unsaved} onSaved={() => setUnsaved(false)} />
        {error && (
          <p className="notice" role="alert">
            {error}
          </p>
        )}

        <fieldset className="settings-source">
          <legend className="sr-only">Sumber Data</legend>
          <p className="settings-head" aria-hidden="true">
            <strong>Sumber Data</strong>
            <span>1 Hz feed</span>
          </p>
          <div className="segmented">
            <label>
              <input type="radio" name="source" checked readOnly />
              <span>Simulasi</span>
            </label>
            <label>
              <input type="radio" name="source" disabled />
              <span>Bluetooth (Final Day)</span>
            </label>
          </div>
          {snapshot.simulated && <p>Layar data menampilkan label DATA SIMULASI.</p>}
        </fieldset>

        <section className="settings-card" aria-label="Izin dan privasi">
          <label className="settings-row">
            <span className="settings-icon">
              <PinIcon />
            </span>
            <span className="settings-text">
              <strong id="location-title">Izin Lokasi</strong>
              <small id="location-status">{asking ? 'Menunggu izin…' : LOCATION_STATUS[snapshot.location]}</small>
            </span>
            <input
              type="checkbox"
              role="switch"
              className="switch"
              aria-labelledby="location-title"
              aria-describedby="location-status"
              checked={snapshot.location === 'on'}
              onChange={(event) => void toggleLocation(event.target.checked)}
            />
          </label>

          <div className="settings-row">
            <span className="settings-icon">
              <PinIcon />
            </span>
            <span className="settings-text">
              <strong>Peta Google</strong>
              <small role="status">{map ? 'Diizinkan • Koordinat dikirim ke Google' : 'Belum diizinkan'}</small>
            </span>
            {map && (
              <button type="button" className="settings-chip" onClick={() => void withdrawMap()}>
                Matikan peta
              </button>
            )}
          </div>

          <details>
            <summary className="settings-row">
              <span className="settings-icon">
                <ShieldIcon />
              </span>
              <span className="settings-text">
                <strong>Privasi &amp; Keamanan</strong>
                <small>Tanpa pelacak. Peta Google hanya dimuat jika Anda memintanya.</small>
              </span>
              <ArrowIcon />
            </summary>
            <ul>
              <li>Catatan shift disimpan di HP ini.</li>
              <li>Lokasi direkam hanya jika Anda mengizinkan.</li>
              <li>Koordinat dikirim ke Google hanya saat Anda meminta peta atau membuka Maps.</li>
              <li>Kecepatan tidak disimpan.</li>
            </ul>
          </details>
        </section>

        <section className="settings-card settings-account">
          <h2>Akun Google (Opsional)</h2>
          <p>
            <strong>Belum tersedia.</strong> Login belum dibuat, jadi belum ada data yang bisa dibagikan. Pantau dan
            riwayat jalan tanpa akun.
          </p>
        </section>

        <DeleteData running={snapshot.status === 'running'} shiftCount={shiftCount} recorder={recorder} onDone={load} />
      </div>
    </Screen>
  );
}
