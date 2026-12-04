import { useEffect, useRef, useState } from 'react';
import { BAND_COPY, type Band } from '../../domain/bands';
import { BandIcon } from '../../ui/BandIcon';
import { ArrowIcon, PinIcon, ShieldIcon } from '../../ui/icons';
import { Logo } from '../../ui/Logo';
import { useTheme } from '../../ui/theme';
import { useRecorder } from '../../ui/useRecorder';
import './onboarding.css';

/** First visit (01). Location is optional: either button leads on to Pantau. */
export function OnboardingScreen({ onDone }: { onDone: () => void }) {
  const [theme] = useTheme();
  const { recorder } = useRecorder();
  const [asking, setAsking] = useState(false);
  const skipped = useRef(false);

  useEffect(() => {
    document.title = 'Selamat datang · BreathSafe';
  }, []);

  async function enable() {
    skipped.current = false;
    setAsking(true);
    // A refusal or a failed save does not hold the rider here; Pantau shows both.
    await recorder.setLocationConsent(true).catch(() => {});
    if (!skipped.current) onDone();
  }

  function skip() {
    skipped.current = true;
    // Withdraws a request still waiting on the browser's permission prompt.
    if (asking) void recorder.setLocationConsent(false).catch(() => {});
    onDone();
  }

  return (
    <main className="onboarding">
      <div className="onboarding-hero">
        <p className="onboarding-brand">
          <Logo theme={theme} height={26} />
          BreathSafe
        </p>
        <h1>Pantau paparan PM2.5 selama shift</h1>
        <p>Tiga band yang terbaca sekilas. Catatan shift tetap di HP Anda.</p>
        <ul aria-label="Tiga band">
          {(Object.keys(BAND_COPY) as Band[]).map((band) => (
            <li key={band} className={`legend-${band}`}>
              <span aria-hidden="true">
                <BandIcon band={band} onBand />
              </span>
              {BAND_COPY[band].label}
            </li>
          ))}
        </ul>
      </div>

      <div className="onboarding-body">
        <section className="onboarding-card">
          <span className="onboarding-icon">
            <ShieldIcon />
          </span>
          <h2>Bukan alat medis</h2>
          <p>Menampilkan estimasi paparan debu halus untuk bantu cek masker, bukan diagnosis.</p>
        </section>

        <section className="onboarding-card onboarding-location">
          <span className="onboarding-icon">
            <PinIcon />
          </span>
          <h2>Izin lokasi</h2>
          <span className="onboarding-optional">Opsional</span>
          <p>Untuk hotspot rute (±200 m) dan deteksi saat berhenti. Tanpa pelacak pihak ketiga.</p>
          <p>
            <strong>Ditolak? Shift tetap berjalan penuh di HP.</strong>
          </p>
        </section>

        <div className="onboarding-actions">
          <button type="button" className="button-primary button-badged" disabled={asking} onClick={enable}>
            <span>{asking ? 'Menunggu izin lokasi…' : 'Aktifkan Lokasi & Lanjut'}</span>
            <span className="button-badge">
              <ArrowIcon />
            </span>
          </button>
          <button type="button" className="button-secondary" onClick={skip}>
            Lewati Izin Lokasi
          </button>
        </div>
      </div>
    </main>
  );
}
