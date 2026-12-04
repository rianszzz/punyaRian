import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { errorText, signInWithGoogle } from '../../data/api';
import './community.css';

/** Sign in with Google, and return to `returnTo`. */
export function GoogleButton({ returnTo }: { returnTo: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // Google (or the server) sends a failed login back here with ?error=…
  const failedBefore = new URLSearchParams(useLocation().search).has('error');

  // "Back" from Google can restore this page exactly as it was left.
  useEffect(() => {
    const restored = () => setBusy(false);
    window.addEventListener('pageshow', restored);
    return () => window.removeEventListener('pageshow', restored);
  }, []);

  async function signIn() {
    setBusy(true);
    setError('');
    try {
      await signInWithGoogle(returnTo);
    } catch (reason) {
      setError(errorText(reason));
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="button-primary cm-google" disabled={busy} onClick={() => void signIn()}>
        <span className="cm-g" aria-hidden="true">
          G
        </span>
        <span>{busy ? 'Membuka Google…' : 'Masuk dengan Google'}</span>
      </button>
      {(error || failedBefore) && (
        <p className="cm-error" role="alert">
          {error || 'Login Google tidak selesai. Coba lagi jika mau.'}
        </p>
      )}
    </>
  );
}
