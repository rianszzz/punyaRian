import { useState } from 'react';
import * as actions from '../../data/account';
import { ApiError, errorText } from '../../data/api';
import { session } from '../../data/session';
import { BAND_COPY } from '../../domain/bands';
import { INVITE_CODE_LENGTH, INVITE_INPUT_MAX_LENGTH } from '../../domain/community';
import { CHECKING_ACCOUNT_COPY } from '../../domain/copy';
import { BandIcon } from '../../ui/BandIcon';
import './community.css';

/** Colour, shape and word together (NF-05). */
export function BandChip({ band }) {
  return (
    <span className="cm-band" data-band={band}>
      <span aria-hidden="true">
        <BandIcon band={band} size={18} onBand />
      </span>
      {BAND_COPY[band].label}
    </span>
  );
}

export function ServerError({ message }) {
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
    {CHECKING_ACCOUNT_COPY}
  </p>
);

export function JoinForm() {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [joined, setJoined] = useState('');

  async function join(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setJoined('');
    try {
      await actions.join(code.trim(), (basecamp) => {
        setCode('');
        setJoined(basecamp.name);
      });
    } catch (reason) {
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
          maxLength={INVITE_INPUT_MAX_LENGTH}
          required
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder={`${INVITE_CODE_LENGTH} karakter`}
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
