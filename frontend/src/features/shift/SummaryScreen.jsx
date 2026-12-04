import { useEffect, useRef, useSyncExternalStore } from 'react';
import { Link, useLocation, useParams } from 'react-router';
import { getData } from '../../data';

import { BAND_COPY, BANDS, COLLECTING_COPY, formatPm25 } from '../../domain/bands';
import { NO_FULL_MINUTE_COPY, NO_LOCATION_COPY } from '../../domain/copy';
import { summarize } from '../../domain/summary';
import { BackLink } from '../../ui/BackLink';
import { clock } from '../../ui/dates';
import { ArrowIcon, PinIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { ErrorCard, Loading } from '../../ui/states';
import { useStored } from '../../ui/useStored';
import { Chart } from './Chart';
import { longDate } from './format';
import { BandBar, NeutralBandIcon } from './parts';
import { PeakCard } from './PeakCard';

const HOTSPOTS_SHOWN = 3;

async function loadShift(id) {
  const { recorder } = getData();
  const shift = await recorder.getShift(id);
  return shift ? { shift, summary: summarize(await recorder.getMinutes(id)) } : null;
}

function Hotspots({ hotspots }) {
  return (
    <section className="sh-card sh-hotspots" aria-labelledby="sh-hotspot-title">
      <div className="sh-row sh-heading">
        <span className="sh-circle">
          <PinIcon />
        </span>
        <h2 id="sh-hotspot-title">Hotspot rute (±200 m)</h2>
      </div>
      {hotspots.length === 0 ? (
        <p>{`${NO_LOCATION_COPY}, jadi hotspot tidak bisa dihitung.`}</p>
      ) : (
        <ol>
          {hotspots.slice(0, HOTSPOTS_SHOWN).map((spot) => {
            const inBand = spot.bandMinutes[spot.band];
            return (
              <li key={spot.label}>
                <p className="sh-area">
                  Area {spot.label} • {spot.lat.toFixed(4)}, {spot.lon.toFixed(4)}
                </p>
                <p className="sh-spot">
                  <NeutralBandIcon band={spot.band} />
                  <span>
                    Rata-rata {formatPm25(spot.pm25)} µg/m³ •{' '}
                    {inBand
                      ? `${inBand} mnt ${BAND_COPY[spot.band].label}`
                      : `${BAND_COPY[spot.band].label}, ${spot.minutes} mnt`}
                  </span>
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

function Summary({ shift, summary }) {
  const { peak, series, bandMinutes, totalMinutes, hotspots } = summary;
  const running = shift.endedAt === null;

  return (
    <>
      <div className="sh-row sh-meta">
        <p>
          {longDate.format(shift.startedAt)} • {clock(shift.startedAt)}–{running ? 'berjalan' : clock(shift.endedAt)}
        </p>
        {peak && <p className="sh-peak-chip">Puncak {formatPm25(peak.pm25)} µg/m³</p>}
      </div>
      {running && (
        <p className="sh-running" role="status">
          Shift masih berjalan. Ringkasan bertambah tiap menit.
        </p>
      )}

      <section className="sh-card sh-chart-card" aria-labelledby="sh-chart-title">
        <div className="sh-row sh-title">
          <h2 id="sh-chart-title">Grafik PM2.5 per waktu</h2>
          <p>µg/m³</p>
        </div>
        {peak ? (
          <Chart series={series} peak={peak} />
        ) : (
          <p className="sh-nodata">{running ? COLLECTING_COPY : NO_FULL_MINUTE_COPY}</p>
        )}
      </section>

      <PeakCard peak={peak} />

      <section className="sh-card" aria-labelledby="sh-duration-title">
        <div className="sh-row sh-title">
          <h2 id="sh-duration-title">Durasi per band</h2>
          <p>Total {totalMinutes} menit</p>
        </div>
        <BandBar counts={bandMinutes} className="sh-bar-big" />
        <ul className="sh-legend">
          {BANDS.map((band) => (
            <li key={band}>
              <NeutralBandIcon band={band} />
              <p>
                {BAND_COPY[band].label}
                <strong>{bandMinutes[band]} mnt</strong>
              </p>
            </li>
          ))}
        </ul>
      </section>

      <Hotspots hotspots={hotspots} />
    </>
  );
}

export function SummaryScreen() {
  const { shiftId = '' } = useParams();
  const { hash } = useLocation();
  const { recorder } = getData();
  const simulatedFeed = useSyncExternalStore(recorder.subscribe, () => recorder.getSnapshot().simulated);
  const { data, error, retry } = useStored(shiftId, () => loadShift(shiftId));
  const positioned = useRef(false);

  // Once, after the content exists: "Lihat lokasi" lands on the location card (F-19a), else the top.
  useEffect(() => {
    if (positioned.current || !data) return;
    positioned.current = true;
    const title = hash === '#lokasi' ? document.getElementById('sh-location-title') : null;
    if (!title) {
      document.documentElement.scrollTop = 0;
      return;
    }
    title.focus({ preventScroll: true });
    document.getElementById('lokasi').scrollIntoView();
  }, [data, hash]);

  return (
    <Screen title="Ringkasan Shift" simulated={data ? data.shift.simulated : simulatedFeed}>
      <div className="sh">
        <BackLink to="/riwayat" label="Kembali ke Riwayat" />
        <SaveFailed />
        {error ? (
          <ErrorCard onRetry={retry} />
        ) : data === undefined ? (
          <Loading>Memuat ringkasan…</Loading>
        ) : data === null ? (
          <div className="card sh-state">
            <p className="sh-strong">Shift tidak ditemukan</p>
            <p>Mungkin sudah dihapus dari HP ini.</p>
            <Link to="/riwayat" className="sh-btn sh-brand">
              Ke Riwayat
            </Link>
          </div>
        ) : (
          <>
            <Summary key={data.shift.id} {...data} />
            <div className="sh-actions">
              <Link to="/komunitas/bagikan" state={{ shiftId }} className="sh-btn sh-brand sh-share">
                Bagikan
                <span>
                  <ArrowIcon />
                </span>
              </Link>
              <Link to="/" className="sh-btn sh-outline">
                Selesai
              </Link>
            </div>
          </>
        )}
      </div>
    </Screen>
  );
}
