import { useEffect, useState, useSyncExternalStore } from 'react';
import { getData } from '../../data';
import { formatPm25 } from '../../domain/bands';
import type { Peak } from '../../domain/summary';
import { PinIcon } from '../../ui/icons';
import { clock, coord } from './format';

function subscribeOnline(onChange: () => void) {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/**
 * F-18, NF-08: the only element here that talks to Google by itself is the iframe,
 * and it exists only with a granted 'map' consent (a tap, now or remembered).
 */
function MapArea({ lat, lon }: { lat: number; lon: number }) {
  const key: string = import.meta.env.VITE_GOOGLE_MAPS_EMBED_KEY ?? '';
  const online = useSyncExternalStore(subscribeOnline, () => navigator.onLine);
  const [granted, setGranted] = useState<boolean>(); // undefined: still reading
  const [problem, setProblem] = useState('');

  useEffect(() => {
    let current = true;
    void getData()
      .store.getConsent()
      .then((consent) => current && setGranted((chosen) => chosen ?? consent.map.granted));
    return () => {
      current = false;
    };
  }, []);

  async function choose(wanted: boolean) {
    setGranted(wanted);
    setProblem('');
    if (await getData().store.setConsent('map', wanted)) return;
    setProblem(
      wanted
        ? 'Pilihan belum tersimpan di HP; mungkin ditanyakan lagi.'
        : 'Peta dimatikan, tetapi belum tersimpan di HP. Bisa aktif lagi setelah aplikasi dibuka ulang.',
    );
  }

  const shown = !!key && online && granted === true;

  return (
    <>
      {shown ? (
        <iframe
          className="sh-map"
          title="Peta lokasi puncak"
          // The key is restricted by HTTP referrer, so Google must receive our origin (TRD 8).
          referrerPolicy="strict-origin-when-cross-origin"
          src={`https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${coord(lat)},${coord(lon)}`}
        />
      ) : (
        <div className="sh-map sh-map-empty">
          <PinIcon />
          <p className="sh-strong" role="status">
            {!key
              ? 'Peta belum dikonfigurasi'
              : !online
                ? 'Peta butuh internet'
                : granted === undefined
                  ? 'Memeriksa pilihan peta…'
                  : 'Peta belum dimuat'}
          </p>
          {!key && <p>Koordinat dan “Buka di Maps” tetap bisa dipakai.</p>}
          {key && online && granted === false && (
            <button type="button" className="sh-btn sh-outline sh-wide" aria-describedby="sh-map-note" onClick={() => void choose(true)}>
              Tampilkan peta
            </button>
          )}
        </div>
      )}
      <div className="sh-row sh-map-foot">
        {granted ? (
          <>
            <p>{shown && 'Peta dari Google'}</p>
            <button type="button" className="sh-btn sh-soft" onClick={() => void choose(false)}>
              Matikan peta
            </button>
          </>
        ) : (
          key && <p id="sh-map-note">Memuat peta mengirim koordinat ini ke Google. Pilihan Anda diingat.</p>
        )}
      </div>
      {problem && <p role="alert">{problem}</p>}
    </>
  );
}

export function PeakCard({ peak }: { peak: Peak | null }) {
  const { lat, lon } = peak ?? {};
  return (
    <section id="lokasi" className="sh-card sh-location" aria-labelledby="sh-location-title">
      <div className="sh-row sh-heading">
        <span className="sh-circle">
          <PinIcon />
        </span>
        <div>
          <h2 id="sh-location-title" tabIndex={-1}>
            Lokasi puncak
          </h2>
          {peak && (
            <p className="sh-muted">
              {formatPm25(peak.pm25)} µg/m³ pada {clock(peak.t)}
            </p>
          )}
        </div>
      </div>
      {lat === undefined || lon === undefined ? (
        <div className="sh-map sh-map-empty">
          <PinIcon />
          <p className="sh-strong">Lokasi tidak direkam</p>
          <p>{peak ? 'Tidak ada posisi pada menit puncak.' : 'Belum ada menit lengkap.'}</p>
        </div>
      ) : (
        <>
          <dl className="sh-coords">
            <div>
              <dt>Lintang</dt>
              <dd>{coord(lat)}</dd>
            </div>
            <div>
              <dt>Bujur</dt>
              <dd>{coord(lon)}</dd>
            </div>
          </dl>
          <MapArea lat={lat} lon={lon} />
          <a
            className="sh-btn sh-brand sh-block"
            href={`https://www.google.com/maps/search/?api=1&query=${coord(lat)},${coord(lon)}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            Buka di Maps<span className="sr-only"> (tab baru, koordinat dikirim ke Google)</span>
          </a>
        </>
      )}
    </section>
  );
}
