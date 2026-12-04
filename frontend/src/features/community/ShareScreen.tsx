import { useState } from 'react';
import { Link, useLocation } from 'react-router';
import { getData } from '../../data';
import { ApiError, errorText, sendContributions, type Basecamp } from '../../data/api';
import { session, type Session } from '../../data/session';
import type { Shift } from '../../data/store';
import { MAX_AGE_DAYS, shareRows, type ShareRow } from '../../domain/community';
import { ArrowIcon } from '../../ui/icons';
import { SaveFailed } from '../../ui/SaveFailed';
import { Screen } from '../../ui/Screen';
import { useSession } from '../../ui/useSession';
import { clock, dayName } from '../shift/format';
import { ErrorCard, Loading } from '../shift/parts';
import { useStored } from '../shift/useStored';
import { GoogleButton } from './GoogleButton';
import { BandChip, Checking, JoinForm, ServerError } from './parts';

const hourText = (hour: number) => `${String(hour).padStart(2, '0')}:00`;
const dateText = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}`;

function Account({
  account,
  basecamp,
  onPick,
}: {
  account: Session;
  basecamp: Basecamp | undefined;
  onPick: (id: string) => void;
}) {
  if (account.status === 'loading') return <Checking />;
  if (account.status === 'error') return <ServerError message="Server tidak bisa dihubungi, belum bisa berbagi." />;

  return (
    <section className="cm-card cm-aqua" aria-labelledby="cm-account">
      <div className="cm-row">
        <h2 id="cm-account">Login Google (opsional)</h2>
        {account.status === 'in' && <p className="cm-chip">Terhubung</p>}
      </div>
      {account.status === 'out' ? (
        <>
          <p role="status">
            {account.expired ? 'Sesi sudah berakhir. Masuk lagi.' : 'Masuk untuk mengirim. Pratinjau di bawah tetap di HP.'}
          </p>
          <GoogleButton returnTo="/komunitas/bagikan" />
        </>
      ) : (
        <>
          <p className="cm-email">{account.me.email}</p>
          {account.me.memberships.length === 0 ? (
            <>
              <p>Masukkan kode basecamp dari koordinator.</p>
              <JoinForm />
            </>
          ) : account.me.memberships.length === 1 ? (
            <p>
              Basecamp tujuan: <strong>{basecamp?.name}</strong> (anggota)
            </p>
          ) : (
            <label className="cm-form">
              Basecamp tujuan
              <select value={basecamp?.id} onChange={(event) => onPick(event.target.value)}>
                {account.me.memberships.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </>
      )}
    </section>
  );
}

function Preview({ rows, basecamp }: { rows: ShareRow[]; basecamp: Basecamp | undefined }) {
  return (
    <>
      <table className="cm-rows">
        <caption className="sr-only">Baris yang akan dikirim</caption>
        <thead>
          <tr>
            <th scope="col">Tgl</th>
            <th scope="col">WIB</th>
            <th scope="col">Sel ±1 km</th>
            <th scope="col">Band</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={`${row.day} ${row.hour} ${row.areaCell}`}>
              <td>{dateText(row.day)}</td>
              <td>{hourText(row.hour)}</td>
              <td>
                {/* If it has to wrap, then between latitude and longitude. */}
                {row.areaCell.split(',')[0]},<wbr />
                {row.areaCell.split(',')[1]}
              </td>
              <td>
                <BandChip band={row.band} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <details className="cm-raw">
        <summary>Lihat isi kiriman persis (JSON)</summary>
        {/* The request body as sent. Over 500 rows, the same rows go in several requests. */}
        <pre tabIndex={0}>{JSON.stringify({ basecampId: basecamp?.id ?? '(belum dipilih)', items: rows })}</pre>
      </details>
    </>
  );
}

function Consent({ basecamp, rows, simulated }: { basecamp: Basecamp; rows: ShareRow[]; simulated: boolean }) {
  const [agreed, setAgreed] = useState(false);
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [message, setMessage] = useState('');
  const [unsaved, setUnsaved] = useState(false);

  async function send() {
    setState('sending');
    try {
      setUnsaved(!(await getData().store.setConsent('share', true)));
      const accepted = await sendContributions(basecamp.id, rows);
      setMessage(`Terkirim: ${accepted} baris diterima ${basecamp.name}.`);
      setState('sent');
    } catch (reason) {
      session.check(reason);
      setMessage(
        reason instanceof ApiError && reason.status === 404
          ? 'Basecamp tidak ditemukan atau kamu bukan anggotanya lagi.'
          : errorText(reason),
      );
      setState('failed');
    }
  }

  return (
    <>
      <section className="cm-card cm-mist" aria-labelledby="cm-consent">
        <h2 id="cm-consent">Sebelum setuju</h2>
        <ul className="cm-terms">
          <li>
            <strong>Pseudonim, bukan anonim.</strong> Server membuat tag dari akunmu agar barismu bisa ditarik. Pengelola
            server secara teknis bisa menautkannya lagi ke akunmu.
          </li>
          <li>Koordinator hanya melihat gabungan area-jam yang berisi minimal 3 kontributor.</li>
          <li>Baris lama tidak dihapus otomatis: tersimpan sampai kamu menariknya atau menghapus akun.</li>
          <li>Pada hari yang sama, tag yang sama dipakai di semua basecamp yang kamu kirimi.</li>
          {simulated && <li>Ini DATA SIMULASI, bukan hasil pengukuran. Basecamp tidak bisa membedakannya.</li>}
        </ul>
        <label className="cm-agree">
          <input
            type="checkbox"
            checked={agreed}
            disabled={state === 'sending' || state === 'sent'}
            onChange={(event) => setAgreed(event.target.checked)}
          />
          <span>
            Saya setuju mengirim {rows.length} baris di atas ke {basecamp.name}, dengan ketentuan tersebut.
          </span>
        </label>
      </section>

      <SaveFailed failed={unsaved} onSaved={() => setUnsaved(false)} />
      {state === 'sent' ? (
        <div className="cm-card" role="status">
          <p>
            <strong>{message}</strong>
          </p>
          <p>
            Bisa ditarik kapan saja di{' '}
            <Link to="/pengaturan" className="cm-link">
              Pengaturan
            </Link>
            .
          </p>
        </div>
      ) : (
        <>
          {state === 'failed' && (
            <p className="notice cm-flush" role="alert">
              <strong>Belum terkirim.</strong> {message} Tidak ada antrean di belakang layar.
            </p>
          )}
          <button
            type="button"
            className="button-primary button-badged cm-send"
            disabled={!agreed || state === 'sending'}
            onClick={() => void send()}
          >
            <span>
              {state === 'sending'
                ? 'Mengirim…'
                : state === 'failed'
                  ? 'Coba kirim lagi'
                  : `Setuju & Kirim (${rows.length} Baris)`}
            </span>
            <span className="button-badge">
              <ArrowIcon />
            </span>
          </button>
        </>
      )}
    </>
  );
}

function ShiftPreview({ shift, basecamp }: { shift: Shift; basecamp: Basecamp | undefined }) {
  const { data, error, retry } = useStored(`share:${shift.id}`, () => getData().store.getMinutes(shift.id));
  if (error) return <ErrorCard onRetry={retry} />;
  if (!data) return <Loading>Menyiapkan pratinjau…</Loading>;
  const { rows, noLocation, outOfRange } = shareRows(data, Date.now());

  return (
    <>
      <section className="cm-card cm-preview" aria-labelledby="cm-preview">
        <div className="cm-row">
          <h2 id="cm-preview">Pratinjau persis data dikirim</h2>
          <p>{rows.length} baris</p>
        </div>
        {rows.length > 0 ? (
          <Preview rows={rows} basecamp={basecamp} />
        ) : (
          <p>
            <strong>Tidak ada yang bisa dibagikan dari shift ini.</strong>
          </p>
        )}
        <p className="cm-muted">Tanpa nama, rute GPS, nilai mentah, atau menit tanpa lokasi.</p>
        {noLocation > 0 && <p className="cm-muted">{noLocation} menit tanpa lokasi tidak ikut.</p>}
        {outOfRange > 0 && (
          <p className="cm-muted">
            {outOfRange} menit di luar rentang {MAX_AGE_DAYS} hari terakhir tidak ikut.
          </p>
        )}
      </section>
      {basecamp && rows.length > 0 && (
        // A different payload is a different consent: the box starts unticked again.
        <Consent
          key={JSON.stringify([basecamp.id, rows])}
          basecamp={basecamp}
          rows={rows}
          simulated={shift.simulated}
        />
      )}
    </>
  );
}

export function ShareScreen() {
  const { store, recorder } = getData();
  const account = useSession();
  // From the shift summary, in history state so the shift id never reaches a URL or the server.
  const from = (useLocation().state as { shiftId?: string } | null)?.shiftId;
  const [picked, setPicked] = useState(from);
  const [basecampId, setBasecampId] = useState('');
  const shifts = useStored('share-shifts', async () =>
    (await store.listShifts()).filter((shift) => shift.endedAt !== null),
  );

  const shift = shifts.data?.find(({ id }) => id === picked) ?? shifts.data?.[0];
  const memberships = account.status === 'in' ? account.me.memberships : [];
  const basecamp = memberships.find(({ id }) => id === basecampId) ?? memberships[0];

  return (
    <Screen title="Bagikan Data" simulated={shift?.simulated ?? recorder.getSnapshot().simulated}>
      <div className="cm">
        {/* Takes the menu button's place (see Layout). */}
        <Link to={from ? `/riwayat/${from}` : '/komunitas'} className="sh-back" aria-label="Kembali">
          <span>
            <ArrowIcon />
          </span>
        </Link>
        <Account account={account} basecamp={basecamp} onPick={setBasecampId} />

        {shifts.error ? (
          <ErrorCard onRetry={shifts.retry} />
        ) : !shifts.data ? (
          <Loading>Memuat shift…</Loading>
        ) : !shift ? (
          <div className="card">
            <p>Belum ada shift selesai untuk dibagikan. Shift yang masih berjalan harus diakhiri dulu.</p>
          </div>
        ) : (
          <>
            <label className="cm-form">
              Shift yang dibagikan
              <select value={shift.id} onChange={(event) => setPicked(event.target.value)}>
                {shifts.data.map((item) => (
                  <option key={item.id} value={item.id}>
                    {dayName(item.startedAt)} • {clock(item.startedAt)}–{clock(item.endedAt!)}
                    {item.simulated ? ' • simulasi' : ''}
                  </option>
                ))}
              </select>
            </label>
            {from && !shifts.data.some(({ id }) => id === from) && (
              <p className="cm-muted">Shift tadi masih berjalan, jadi yang tampil shift selesai terbaru.</p>
            )}
            <ShiftPreview key={shift.id} shift={shift} basecamp={basecamp} />
          </>
        )}
      </div>
    </Screen>
  );
}
