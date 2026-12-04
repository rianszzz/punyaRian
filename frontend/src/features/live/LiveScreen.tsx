import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { MINUTE_MS } from '../../domain/average';
import { BAND_COPY, COLLECTING_COPY, formatPm25, type Band } from '../../domain/bands';
import type { Snapshot } from '../../data/recorder';
import { BandIcon } from '../../ui/BandIcon';
import { ArrowIcon, ClockIcon, DropletIcon, PinIcon, PlayIcon, StopIcon, WaveIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { useRecorder } from '../../ui/useRecorder';
import { Sparkline } from './Sparkline';
import './live.css';

const LOCATION = {
  on: { value: 'Aktif', note: 'Hotspot & berhenti' },
  off: { value: 'Nonaktif', note: 'Shift tetap jalan' },
  denied: { value: 'Ditolak', note: 'Shift tetap jalan' },
};

const SHIFT_NOTE: Record<Band, string> = { green: 'Log 1 mnt aktif', yellow: 'Siaga masker', red: 'Berhenti → cek' };

/** hh:mm */
function formatDuration(ms: number) {
  const minutes = Math.max(0, Math.floor(ms / MINUTE_MS));
  return [Math.floor(minutes / 60), minutes % 60].map((part) => String(part).padStart(2, '0')).join(':');
}

export function LiveScreen() {
  const { snapshot, recorder } = useRecorder();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const running = snapshot.status === 'running';

  async function start() {
    setBusy(true);
    setMessage('');
    try {
      await recorder.start();
    } catch {
      setMessage('Shift gagal dimulai. Coba lagi.');
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    setBusy(true);
    setMessage('');
    try {
      const id = await recorder.stop();
      if (id) return void navigate(`/riwayat/${id}`);
      setMessage('Shift terlalu singkat: belum ada satu menit data, jadi tidak disimpan.');
    } catch {
      setMessage('Shift gagal diakhiri dengan benar. Periksa Riwayat.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen
      title="Pantau"
      simulated={snapshot.simulated}
      lead={
        running ? (
          <p className="live-status">SHIFT BERJALAN</p>
        ) : (
          <p className="live-greeting">
            <strong>Halo, Rider</strong>
            <span>Siap mulai shift</span>
          </p>
        )
      }
    >
      <div className="live">
        <SaveFailed />
        {running ? <Running snapshot={snapshot} /> : <Standby snapshot={snapshot} />}
        <p className="live-message" role="status">
          {message}
        </p>
        <button
          // A new button per state, so a double tap on "Mulai" cannot land on "Akhiri".
          key={snapshot.status}
          type="button"
          className="button-primary button-badged"
          disabled={busy}
          onClick={running ? stop : start}
        >
          <span>{running ? 'Akhiri Shift' : 'Mulai Shift'}</span>
          <span className="button-badge">{running ? <StopIcon /> : <PlayIcon />}</span>
        </button>
      </div>
    </Screen>
  );
}

function Standby({ snapshot }: { snapshot: Snapshot }) {
  const location = LOCATION[snapshot.location];
  return (
    <>
      <section className="hero hero-idle" aria-labelledby="hero-title">
        <div className="hero-top">
          <p className="hero-pill">
            <span className="dot" />
            STANDBY • FEED SIAP
          </p>
          <span className="icon-circle">
            <WaveIcon />
          </span>
        </div>
        <NoValue />
        <h2 id="hero-title">Belum ada shift aktif</h2>
        <p>Ketuk Mulai Shift untuk kumpulkan rata-rata 1 menit pertama.</p>
      </section>

      <div className="bento">
        <Link className="tile" to="/pengaturan">
          <span className="tile-label">Sumber Feed</span>
          <span className="icon-circle">
            <WaveIcon />
          </span>
          <strong>{snapshot.simulated ? 'Simulasi' : 'Bluetooth'}</strong>
          <span className="tile-note">
            1 Hz • Koreksi RH
            <ArrowIcon />
          </span>
        </Link>
        <div className="tile tile-mist">
          <span className="tile-label">Izin Lokasi</span>
          <span className="icon-circle">
            <PinIcon />
          </span>
          <strong>{location.value}</strong>
          <span className="tile-note">{location.note}</span>
        </div>
      </div>

      <div className="info-card">
        <span className="icon-circle">
          <ClockIcon />
        </span>
        <p>
          <strong>Menit pertama: mengumpulkan data</strong>
          <span>Log shift tersimpan offline di HP (IndexedDB).</span>
        </p>
      </div>
    </>
  );
}

function NoValue() {
  return (
    <p className="hero-value" aria-hidden="true">
      <span>--.-</span>
      <small>µg/m³</small>
    </p>
  );
}

function Running({ snapshot }: { snapshot: Snapshot }) {
  const { current, latest, minutes, shift } = snapshot;
  const band = current?.band ?? null;
  const copy = band ? BAND_COPY[band] : null;
  const rh = current?.rh ?? latest?.rh;
  const pm10 = current?.pm10 ?? latest?.pm10;
  const lastT = minutes.at(-1)?.t ?? 0;
  const trend = minutes.filter((minute) => minute.t > lastT - 12 * MINUTE_MS).map((minute) => minute.pm25);

  return (
    <>
      {/* Announced only when the band changes, not on every new value. */}
      <p className="sr-only" aria-live="polite">
        {copy ? `Band ${copy.label}. ${copy.title}. ${copy.action}.` : COLLECTING_COPY}
      </p>

      {current && copy ? (
        <section className={`hero hero-band hero-${current.band}`} aria-labelledby="hero-title">
          <div className="hero-top">
            <p className="hero-pill">
              <span aria-hidden="true">
                <BandIcon band={current.band} size={24} onBand />
              </span>
              {copy.label.toUpperCase()}
            </p>
            <p className="hero-caption">Rata-rata 1 mnt</p>
          </div>
          <p className="hero-value">
            <span>{formatPm25(current.pm25)}</span>
            <small>µg/m³</small>
          </p>
          <h2 id="hero-title">{copy.title}</h2>
          <p className="hero-action">{copy.action}</p>
        </section>
      ) : (
        <section className="hero hero-idle" aria-labelledby="hero-title">
          <div className="hero-top">
            <p className="hero-pill">
              <span className="dot" />
              BELUM ADA BAND
            </p>
            <span className="icon-circle">
              <WaveIcon />
            </span>
          </div>
          <NoValue />
          <h2 id="hero-title">{COLLECTING_COPY}</h2>
          <p>Band muncul setelah satu menit data terkumpul.</p>
        </section>
      )}

      <div className="bento">
        <div className="tile">
          <span className="tile-label">Kelembapan</span>
          <span className="icon-circle">
            <DropletIcon />
          </span>
          <strong>RH {rh === undefined ? '--' : Math.round(rh)}%</strong>
          <span className="tile-note">Koreksi Barkjohn</span>
        </div>
        <div className="tile tile-aqua">
          <span className="tile-label">Durasi Shift</span>
          <span className="icon-circle">
            <ClockIcon />
          </span>
          {/* ponytail: the feed's clock, re-rendered by each reading; add a timer if a feed can go silent. */}
          <strong>{formatDuration(shift && latest ? latest.t - shift.startedAt : 0)}</strong>
          <span className="tile-note">{SHIFT_NOTE[band ?? 'green']}</span>
        </div>
      </div>

      <div className="trend">
        <p>
          <strong>Tren 12 menit terakhir</strong>
          <span>PM10: {pm10 === undefined ? '--' : Math.round(pm10)} µg/m³</span>
        </p>
        <Sparkline values={trend} />
      </div>
    </>
  );
}
