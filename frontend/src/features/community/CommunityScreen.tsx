import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { getData } from '../../data';
import { createBasecamp, errorText, joinBasecamp, type CoordinatedBasecamp, type Me } from '../../data/api';
import { session } from '../../data/session';
import { ArrowIcon, CommunityIcon } from '../../ui/icons';
import { Screen } from '../../ui/Screen';
import { useSession } from '../../ui/useSession';
import { GoogleButton } from './GoogleButton';
import { Checking, JoinForm, ServerError } from './parts';

function LoggedOut({ expired }: { expired: boolean }) {
  return (
    <>
      <section className="cm-card cm-aqua" aria-labelledby="cm-hero">
        <div className="cm-row">
          <span className="cm-circle">
            <CommunityIcon />
          </span>
          <p className="cm-chip">Login opsional</p>
        </div>
        <h2 id="cm-hero" className="cm-hero-title">
          Pantau tetap jalan tanpa akun
        </h2>
        <p>
          Login hanya untuk kirim ringkasan ke basecamp. Monitor, riwayat lokal, dan cek masker tetap jalan tanpa akun.
        </p>
        {expired && <p role="status">Sesi sudah berakhir. Masuk lagi.</p>}
        <GoogleButton returnTo="/komunitas" />
      </section>

      <p className="cm-lead">Setelah login, pilih peran Anda:</p>
      <section className="cm-card">
        <div className="cm-row">
          <h2>Gabung dengan kode undangan</h2>
          <p className="cm-chip cm-soft">Anggota</p>
        </div>
        <p>Masukkan kode dari koordinator untuk kirim ringkasan ±1 km.</p>
      </section>
      <section className="cm-card cm-mist">
        <div className="cm-row">
          <h2>Buat basecamp baru</h2>
          <p className="cm-chip">Koordinator</p>
        </div>
        <p>Jadi koordinator komunitas. Buat kode undangan dan lihat heatmap agregat area (±1 km, ≥3 rider).</p>
      </section>
    </>
  );
}

function Coordinated({ basecamp, member }: { basecamp: CoordinatedBasecamp; member: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Creating a basecamp does not make the coordinator a contributor: they join like anyone.
  async function join() {
    setBusy(true);
    setError('');
    try {
      await joinBasecamp(basecamp.inviteCode);
      await session.refresh();
    } catch (reason) {
      session.check(reason);
      setError(errorText(reason));
    }
    setBusy(false);
  }

  return (
    <section className="cm-card cm-mist" aria-label={`Basecamp ${basecamp.name}`}>
      <div className="cm-row">
        <h2>{basecamp.name}</h2>
        <p className="cm-chip">Koordinator</p>
      </div>
      <p>Kode undangan, berikan ke rider:</p>
      <p className="cm-code">{basecamp.inviteCode}</p>
      <Link to="/koordinator" state={{ basecampId: basecamp.id }} className="button-primary button-badged cm-action">
        <span>Buka dasbor</span>
        <span className="button-badge">
          <ArrowIcon />
        </span>
      </Link>
      {!member && (
        <button type="button" className="button-secondary cm-action" disabled={busy} onClick={() => void join()}>
          {busy ? 'Bergabung…' : 'Ikut berbagi sebagai anggota'}
        </button>
      )}
      {error && (
        <p className="cm-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function CreateForm() {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState<CoordinatedBasecamp | null>(null);

  async function create(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return setError('Isi nama basecamp.');
    setBusy(true);
    setError('');
    setCreated(null);
    try {
      setCreated(await createBasecamp(name.trim()));
      setName('');
      await session.refresh();
    } catch (reason) {
      session.check(reason);
      setError(errorText(reason));
    }
    setBusy(false);
  }

  return (
    <section className="cm-card cm-mist" aria-labelledby="cm-create">
      <div className="cm-row">
        <h2 id="cm-create">Buat basecamp baru</h2>
        <p className="cm-chip">Koordinator</p>
      </div>
      <p>
        Dapat kode undangan dan heatmap agregat area (±1 km, ≥3 rider). Jika akunmu dihapus, basecamp ini ikut
        terhapus.
      </p>
      <form className="cm-form" onSubmit={(event) => void create(event)}>
        <label htmlFor="cm-name">Nama basecamp</label>
        <input
          id="cm-name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          required
          autoComplete="off"
        />
        <button type="submit" className="button-primary button-badged cm-action" disabled={busy}>
          <span>{busy ? 'Membuat…' : 'Buat Basecamp Baru'}</span>
          <span className="button-badge">
            <ArrowIcon />
          </span>
        </button>
        {error && (
          <p className="cm-error" role="alert">
            {error}
          </p>
        )}
        {created && (
          <p role="status">
            {created.name} dibuat. Kode undangan: <strong>{created.inviteCode}</strong>
          </p>
        )}
      </form>
    </section>
  );
}

function LoggedIn({ me }: { me: Me }) {
  return (
    <>
      <section className="cm-card cm-aqua" aria-label="Akun">
        <div className="cm-row">
          <p className="cm-email">{me.email}</p>
          <p className="cm-chip">Terhubung</p>
        </div>
        {me.memberships.length > 0 ? (
          <>
            <p>
              Anggota: <strong>{me.memberships.map((basecamp) => basecamp.name).join(', ')}</strong>
            </p>
            <Link to="/komunitas/bagikan" className="button-primary button-badged cm-action">
              <span>Bagikan ringkasan</span>
              <span className="button-badge">
                <ArrowIcon />
              </span>
            </Link>
          </>
        ) : (
          <p>Belum jadi anggota basecamp. Tidak ada data yang terkirim.</p>
        )}
        <p>
          <Link to="/pengaturan" className="cm-link">
            Keluar, tarik data, atau hapus akun di Pengaturan
          </Link>
        </p>
      </section>

      {me.coordinated.map((basecamp) => (
        <Coordinated
          key={basecamp.id}
          basecamp={basecamp}
          member={me.memberships.some((joined) => joined.id === basecamp.id)}
        />
      ))}

      <section className="cm-card" aria-labelledby="cm-join">
        <div className="cm-row">
          <h2 id="cm-join">Gabung dengan kode undangan</h2>
          <p className="cm-chip cm-soft">Anggota</p>
        </div>
        <p>Koordinator hanya melihat agregat area, bukan daftar anggota.</p>
        <JoinForm />
      </section>

      <CreateForm />
    </>
  );
}

export function CommunityScreen() {
  const { recorder } = getData();
  const account = useSession();

  return (
    <Screen title="Komunitas" simulated={recorder.getSnapshot().simulated}>
      <div className="cm">
        {account.status === 'loading' && <Checking />}
        {account.status === 'error' && <ServerError message="Server tidak bisa dihubungi." />}
        {(account.status === 'out' || account.status === 'error') && (
          <LoggedOut expired={account.status === 'out' && !!account.expired} />
        )}
        {account.status === 'in' && <LoggedIn me={account.me} />}
      </div>
    </Screen>
  );
}
