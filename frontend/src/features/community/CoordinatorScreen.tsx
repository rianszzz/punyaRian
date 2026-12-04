import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { getData } from '../../data';
import { ApiError, errorText, getSummary, type CoordinatedBasecamp, type Summary } from '../../data/api';
import { session } from '../../data/session';
import { BAND_COPY, type Band } from '../../domain/bands';
import { heatmap, type Area } from '../../domain/community';
import { BandIcon } from '../../ui/BandIcon';
import { CommunityIcon } from '../../ui/icons';
import { Screen } from '../../ui/Screen';
import { useSession } from '../../ui/useSession';
import { BandChip, Checking, ServerError } from './parts';
import './community.css';

const LETTER: Record<Band, string> = { green: 'H', yellow: 'K', red: 'M' };
const BANDS = Object.keys(LETTER) as Band[];
const hh = (hour: number) => String(hour).padStart(2, '0');
// A calendar date, not an instant: formatted in UTC so no phone time zone can shift it.
const dayFormat = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function Heatmap({ hours, areas, minimum }: { hours: number[]; areas: Area[]; minimum: number }) {
  return (
    <section className="cm-card" aria-labelledby="cm-heat">
      <div className="cm-row">
        <h2 id="cm-heat">Heatmap Jam × Band</h2>
        <p className="cm-muted">Ambang ≥{minimum} rider</p>
      </div>
      <div className="cm-scroll" role="region" aria-label="Tabel heatmap, bisa digeser" tabIndex={0}>
        <table className="cm-heat">
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">Area</span>
              </th>
              {hours.map((hour) => (
                <th key={hour} scope="col">
                  {hh(hour)}
                  <span className="sr-only">.00 WIB</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {areas.map((area) => (
              <tr key={area.areaCell}>
                <th scope="row">Area {area.label}</th>
                {hours.map((hour) => {
                  const cell = area.hours.get(hour);
                  const detail = cell
                    ? `${BAND_COPY[cell.band].label}, ${cell.contributors} kontributor: ` +
                      BANDS.map((band) => `${BAND_COPY[band].label} ${cell.bands[band]}`).join(', ')
                    : 'data belum cukup';
                  return (
                    <td key={hour}>
                      <span className="cm-square" data-band={cell?.band} title={detail}>
                        <span aria-hidden="true">{cell ? LETTER[cell.band] : '—'}</span>
                        <span className="sr-only">{detail}</span>
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className="cm-legend" aria-label="Keterangan">
        {BANDS.map((band) => (
          <li key={band}>
            <span aria-hidden="true">
              <BandIcon band={band} size={16} />
            </span>
            {LETTER[band]} = {BAND_COPY[band].label}
          </li>
        ))}
        <li>
          <span className="cm-square cm-key" aria-hidden="true">
            —
          </span>
          data belum cukup
        </li>
      </ul>
      <p className="cm-muted">
        Huruf = band yang paling banyak dilaporkan; jika seri, yang lebih tinggi. Kosong berarti kurang dari {minimum}{' '}
        kontributor atau tidak ada data.
      </p>
    </section>
  );
}

function Dashboard({ summary }: { summary: Summary }) {
  const days = [...new Set(summary.cells.map((cell) => cell.day))].sort().reverse();
  const [picked, setPicked] = useState('');
  const day = days.includes(picked) ? picked : days[0];

  if (!day) {
    return (
      <div className="card">
        <p>
          <strong>Data belum cukup.</strong> Belum ada area-jam dengan minimal {summary.minContributors} kontributor
          dalam 30 hari terakhir.
        </p>
      </div>
    );
  }
  const { hours, areas } = heatmap(summary.cells, day);

  return (
    <>
      <label className="cm-form">
        Hari (WIB)
        <select value={day} onChange={(event) => setPicked(event.target.value)}>
          {days.map((value) => (
            <option key={value} value={value}>
              {dayFormat.format(Date.parse(value))}
            </option>
          ))}
        </select>
      </label>
      <Heatmap hours={hours} areas={areas} minimum={summary.minContributors} />
      <div className="cm-row">
        <h2 className="cm-lead">Area (±1 km) • Agregat</h2>
        <p className="cm-muted">Tanpa data individu</p>
      </div>
      <ul className="cm-areas">
        {areas.map((area) => (
          <li key={area.areaCell} className="cm-card">
            <div>
              <p>
                <strong>
                  Area {area.label} • {area.areaCell}
                </strong>
              </p>
              <p className="cm-muted">
                {area.fewest === area.most ? area.most : `${area.fewest}–${area.most}`} kontributor per jam •{' '}
                {area.hours.size} jam
              </p>
            </div>
            <div className="cm-highest">
              <p className="cm-muted">Tertinggi</p>
              <BandChip band={area.band} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}

function Basecamps({ list }: { list: CoordinatedBasecamp[] }) {
  const from = (useLocation().state as { basecampId?: string } | null)?.basecampId;
  const [picked, setPicked] = useState(from);
  const basecamp = list.find(({ id }) => id === picked) ?? list[0]!;
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<{ id: string; summary?: Summary; error?: string }>({ id: '' });

  useEffect(() => {
    let current = true;
    setLoaded({ id: basecamp.id });
    getSummary(basecamp.id).then(
      (summary) => current && setLoaded({ id: basecamp.id, summary }),
      (reason) => {
        if (!current) return;
        session.check(reason);
        const gone = reason instanceof ApiError && reason.status === 404;
        setLoaded({ id: basecamp.id, error: gone ? 'Basecamp tidak ditemukan.' : errorText(reason) });
      },
    );
    return () => {
      current = false;
    };
  }, [basecamp.id, attempt]);

  const { summary, error } = loaded.id === basecamp.id ? loaded : ({} as Partial<typeof loaded>);

  return (
    <>
      <div className="cm-banner">
        <CommunityIcon />
        <p>
          {basecamp.name} • Kode <span className="cm-select">{basecamp.inviteCode}</span>
        </p>
      </div>
      {list.length > 1 && (
        <label className="cm-form">
          Basecamp
          <select value={basecamp.id} onChange={(event) => setPicked(event.target.value)}>
            {list.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {error ? (
        <div className="notice cm-flush" role="alert">
          <p>{error}</p>
          <button type="button" className="button-secondary" onClick={() => setAttempt((n) => n + 1)}>
            Coba lagi
          </button>
        </div>
      ) : !summary ? (
        <p className="card" role="status">
          Memuat ringkasan basecamp…
        </p>
      ) : (
        <>
          <Dashboard key={basecamp.id} summary={summary} />
          <button type="button" className="button-secondary cm-flush" onClick={() => setAttempt((n) => n + 1)}>
            Muat ulang
          </button>
        </>
      )}
    </>
  );
}

export function CoordinatorScreen() {
  const { recorder } = getData();
  const account = useSession();
  const list = account.status === 'in' ? account.me.coordinated : [];

  return (
    <Screen title="Koordinator" simulated={recorder.getSnapshot().simulated}>
      <div className="cm">
        {account.status === 'loading' ? (
          <Checking />
        ) : account.status === 'error' ? (
          <ServerError message="Server tidak bisa dihubungi." />
        ) : list.length > 0 ? (
          <Basecamps list={list} />
        ) : (
          <div className="card">
            <p>
              {account.status === 'out' ? 'Masuk dulu untuk melihat dasbor.' : 'Kamu belum mengoordinasi basecamp.'}{' '}
              <Link to="/komunitas" className="cm-link">
                Ke Komunitas
              </Link>
            </p>
          </div>
        )}
      </div>
    </Screen>
  );
}
