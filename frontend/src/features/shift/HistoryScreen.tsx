import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from 'react-router';
import { getData } from '../../data';
import type { Shift } from '../../data/store';
import { MINUTE_MS } from '../../domain/average';
import { bandOf, BAND_COPY, COLLECTING_COPY, formatPm25 } from '../../domain/bands';
import { summarize, type ShiftSummary } from '../../domain/summary';
import { BandIcon } from '../../ui/BandIcon';
import { PinIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { BANDS, clock, coord, dayName, dayStart, duration } from './format';
import { BandBar, ErrorCard, Loading, TrashIcon } from './parts';
import { useStored } from './useStored';

type Entry = { shift: Shift; summary: ShiftSummary };

async function loadHistory(): Promise<Entry[]> {
  const { store } = getData();
  const shifts = await store.listShifts();
  return Promise.all(shifts.map(async (shift) => ({ shift, summary: summarize(await store.getMinutes(shift.id)) })));
}

/** A running shift is counted up to its last complete minute (the feed may have its own clock). */
function lengthOf({ shift, summary }: Entry) {
  const last = summary.series.at(-1);
  return (shift.endedAt ?? (last ? last.t + MINUTE_MS : shift.startedAt)) - shift.startedAt;
}

function Week({ entries, saveFailed }: { entries: Entry[]; saveFailed: boolean }) {
  const since = dayStart(Date.now(), 6); // today and the 6 days before
  const week = entries.filter(({ shift }) => shift.startedAt >= since);
  const counts = { green: 0, yellow: 0, red: 0 };
  for (const { summary } of week) for (const band of BANDS) counts[band] += summary.bandMinutes[band];

  return (
    <section className="sh-week" aria-labelledby="sh-week-title">
      <div>
        <h2 id="sh-week-title">7 hari terakhir • Lokal HP</h2>
        <p className="sh-week-total">
          {week.length} Shift • {duration(week.reduce((sum, entry) => sum + lengthOf(entry), 0))}
        </p>
        <p>{saveFailed ? 'Sebagian belum tersimpan' : 'Tersimpan di IndexedDB'}</p>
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

function ShiftCard({ entry, onDeleted }: { entry: Entry; onDeleted: () => void }) {
  const { shift, summary } = entry;
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const trash = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    if (confirming) cancel.current?.focus();
    else if (wasConfirming.current) trash.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);

  const running = shift.endedAt === null;
  const when = `${dayName(shift.startedAt)} • ${clock(shift.startedAt)}–${running ? 'berjalan' : clock(shift.endedAt!)}`;
  const { peak } = summary;
  const band = peak && bandOf(peak.pm25);
  const located = peak?.lat !== undefined && peak.lon !== undefined;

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
          <p className="sh-muted">{running ? COLLECTING_COPY : 'Belum ada data satu menit penuh'}</p>
        )}

        <div className="sh-row sh-place">
          <PinIcon />
          <p className="sh-strong">
            {located ? `${coord(peak.lat!)}, ${coord(peak.lon!)}` : 'Lokasi tidak direkam'}
          </p>
          {located && (
            <Link to={`/riwayat/${shift.id}#lokasi`} className="sh-btn sh-soft sh-above" aria-label={`Lihat lokasi shift ${when}`}>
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
  const { data, error, saveFailed, retry } = useStored('history', loadHistory);
  const [deleted, setDeleted] = useState<string[]>([]);
  const status = useRef<HTMLParagraphElement>(null);

  const entries = data?.filter(({ shift }) => !deleted.includes(shift.id));
  const simulated = entries?.length ? entries.some(({ shift }) => shift.simulated) : simulatedFeed;

  function onDeleted(id: string) {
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
            <Week entries={entries} saveFailed={saveFailed} />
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
