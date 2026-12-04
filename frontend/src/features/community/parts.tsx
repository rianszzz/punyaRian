import { useState, type FormEvent } from 'react';
import { ApiError, errorText, joinBasecamp } from '../../data/api';
import { session } from '../../data/session';
import { BAND_COPY, type Band } from '../../domain/bands';
import { BandIcon } from '../../ui/BandIcon';
import './community.css';

/** Colour, shape and word together (NF-05). */
export function BandChip({ band }: { band: Band }) {
  return (
    <span className="cm-band" data-band={band}>
      <span aria-hidden="true">
        <BandIcon band={band} size={18} onBand />
      </span>
      {BAND_COPY[band].label}
    </span>
  );
}

export function ServerError({ message }: { message: string }) {
  return (
    <div className="notice cm-flush" role="alert">
      <p>
        <strong>{message}</strong> Pantau dan riwayat tetap jalan tanpa server.
      </p>
      <button type="button" className="button-secondary" onClick={() => void session.refresh()}>
        Coba lagi
      </button>
    </div>
  );
}

export const Checking = () => (
  <p className="card" role="status">
    Memeriksa akun…
  </p>
);

export function JoinForm() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState('');

  async function join(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setJoined('');
    try {
      const basecamp = await joinBasecamp(code.trim());
      setCode('');
      setJoined(basecamp.name);
      await session.refresh();
    } catch (reason) {
      session.check(reason);
      setError(
        reason instanceof ApiError && reason.code === 'invalid_code'
          ? 'Kode undangan tidak ditemukan. Cek lagi dengan koordinator.'
          : errorText(reason),
      );
    }
    setBusy(false);
  }

  return (
    <form className="cm-form" onSubmit={(event) => void join(event)}>
      <label htmlFor="cm-code">Kode undangan</label>
      <div className="cm-field">
        <input
          id="cm-code"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          maxLength={32}
          required
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="10 karakter"
        />
        <button type="submit" className="cm-button" disabled={busy}>
          {busy ? 'Mengecek…' : 'Gabung'}
        </button>
      </div>
      {error && (
        <p className="cm-error" role="alert">
          {error}
        </p>
      )}
      {joined && <p role="status">Kamu bergabung dengan {joined}.</p>}
    </form>
  );
}
