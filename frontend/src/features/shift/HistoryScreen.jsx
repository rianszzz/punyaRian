import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { getData } from '../../data';

import { minuteEnd } from '../../domain/average';
import { bandOf, BAND_COPY, COLLECTING_COPY, countBands, formatPm25 } from '../../domain/bands';
import { NO_FULL_MINUTE_COPY, NO_LOCATION_COPY } from '../../domain/copy';
import { hasPosition } from '../../domain/position';
import { summarize } from '../../domain/summary';
import { BandIcon } from '../../ui/BandIcon';
import { clock, dayName, dayStart } from '../../ui/dates';
import { PinIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { ErrorCard, Loading } from '../../ui/states';
import { useStored } from '../../ui/useStored';
import { useUnsaved } from '../../ui/useUnsaved';
import { coord, duration } from './format';
import { BandBar, TrashIcon } from './parts';

async function loadHistory() {
  const { recorder } = getData();
  const shifts = await recorder.listShifts();
  return Promise.all(shifts.map(async (shift) => ({ shift, summary: summarize(await recorder.getMinutes(shift.id)) })));
}

/** A running shift is counted up to its last complete minute (the feed may have its own clock). */
function lengthOf({ shift, summary }) {
  const last = summary.series.at(-1);
  return (shift.endedAt ?? (last ? minuteEnd(last) : shift.startedAt)) - shift.startedAt;
}

function Week({ entries }) {
  const unsaved = useUnsaved();
  const since = dayStart(Date.now(), 6); // today and the 6 days before
  const week = entries.filter(({ shift }) => shift.startedAt >= since);
  const counts = countBands(week.flatMap(({ summary }) => summary.series));

  return (
    <section className="sh-week" aria-labelledby="sh-week-title">
      <div>
        <h2 id="sh-week-title">7 hari terakhir • Lokal HP</h2>
        <p className="sh-week-total">
          {week.length} Shift • {duration(week.reduce((sum, entry) => sum + lengthOf(entry), 0))}
        </p>
        <p>{unsaved ? 'Sebagian belum tersimpan' : 'Tersimpan di IndexedDB'}</p>
      </div>
      {counts.green + counts.yellow + counts.red > 0 && (
        <div className="sh-week-bands">
          <BandBar counts={counts} />
          <p aria-hidden="true">Proporsi band</p>
        </div>
      )}
    </section>
  );
}

function ShiftCard({ entry, onDeleted }) {
  const { shift, summary } = entry;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const trash = useRef(null);
  const cancel = useRef(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (confirming) cancel.current?.focus();
    else if (wasConfirming.current) trash.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const running = shift.endedAt === null;
  const when = `${dayName(shift.startedAt)} • ${clock(shift.startedAt)}–${running ? 'berjalan' : clock(shift.endedAt)}`;
  const { peak } = summary;
  const band = peak && bandOf(peak.pm25);
  const located = hasPosition(peak);

  async function remove() {
    setBusy(true);
    setFailed(false);
    try {
      await getData().recorder.deleteShift(shift.id); // recorder: stops it first if running
      onDeleted();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <li className="sh-shift">
      <article aria-label={`Shift ${when}`}>
        <div className="sh-row">
          <h2>
            {/* Stretched over the card: tap anywhere for the summary. */}
            <Link to={`/riwayat/${shift.id}`} className="sh-open">
              {when}
            </Link>
          </h2>
          <p className="sh-chip">{duration(lengthOf(entry))}</p>
          <button
            ref={trash}
            type="button"
            className="sh-trash sh-above"
            aria-label={`Hapus shift ${when}`}
            aria-expanded={confirming}
            onClick={() => setConfirming(true)}
          >
            <TrashIcon />
          </button>
        </div>

        {peak && band ? (
          <>
            <p className="sh-peak" data-band={band}>
              <span aria-hidden="true">
                <BandIcon band={band} size={18} onBand />
              </span>
              Puncak {BAND_COPY[band].label} • {formatPm25(peak.pm25)} µg/m³
            </p>
            <BandBar counts={summary.bandMinutes} />
          </>
        ) : (
          <p className="sh-muted">{running ? COLLECTING_COPY : NO_FULL_MINUTE_COPY}</p>
        )}

        <div className="sh-row sh-place">
          <PinIcon />
          <p className="sh-strong">{located ? `${coord(peak.lat)}, ${coord(peak.lon)}` : NO_LOCATION_COPY}</p>
          {located && (
            <Link
              to={`/riwayat/${shift.id}#lokasi`}
              className="sh-btn sh-soft sh-above"
              aria-label={`Lihat lokasi shift ${when}`}
            >
              Lihat lokasi
            </Link>
          )}
        </div>

        {confirming && (
          <div className="sh-confirm sh-above" role="group" aria-labelledby={`sh-confirm-${shift.id}`}>
            <p id={`sh-confirm-${shift.id}`} className="sh-strong">
              Hapus shift ini?{running && ' Shift yang berjalan akan dihentikan.'} Data tidak bisa dikembalikan.
            </p>
            {failed && <p role="alert">Gagal menghapus. Data masih ada, coba lagi.</p>}
            <div className="sh-row">
              <button ref={cancel} type="button" className="sh-btn sh-outline" onClick={() => setConfirming(false)}>
                Batal
              </button>
              <button type="button" className="sh-btn sh-brand" disabled={busy} onClick={() => void remove()}>
                Hapus
              </button>
            </div>
          </div>
        )}
      </article>
    </li>
  );
}

export function HistoryScreen() {
  const { recorder } = getData();
  const simulatedFeed = useSyncExternalStore(recorder.subscribe, () => recorder.getSnapshot().simulated);
  const { data, error, retry } = useStored('history', loadHistory);
  const [deleted, setDeleted] = useState([]);
  const status = useRef(null);

  const entries = data?.filter(({ shift }) => !deleted.includes(shift.id));
  const simulated = entries?.length ? entries.some(({ shift }) => shift.simulated) : simulatedFeed;

  function onDeleted(id) {
    setDeleted((ids) => [...ids, id]);
    status.current?.focus(); // the button that had focus is gone
  }

  return (
    <Screen title="Riwayat Shift" simulated={simulated}>
      <div className="sh">
        <p ref={status} tabIndex={-1} role="status" className="sr-only">
          {deleted.length > 0 && `Shift dihapus (${deleted.length}).`}
        </p>
        <SaveFailed />
        {error ? (
          <ErrorCard onRetry={retry} />
        ) : !entries ? (
          <Loading>Memuat riwayat…</Loading>
        ) : entries.length === 0 ? (
          <div className="card sh-state">
            <p className="sh-strong">Belum ada shift</p>
            <p>Shift yang kamu rekam tersimpan di HP ini dan muncul di sini.</p>
            <Link to="/" className="sh-btn sh-brand">
              Mulai dari Pantau
            </Link>
          </div>
        ) : (
          <>
            <Week entries={entries} />
            <ul className="sh-list">
              {entries.map((entry) => (
                <ShiftCard key={entry.shift.id} entry={entry} onDeleted={() => onDeleted(entry.shift.id)} />
              ))}
            </ul>
            <p className="sh-hint">Ketuk shift untuk ringkasan &amp; hotspot rute</p>
          </>
        )}
      </div>
    </Screen>
  );
}
