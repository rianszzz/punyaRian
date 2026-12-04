import { getData } from '../data';
import { useUnsaved } from './useUnsaved';

/** Shown on any screen while something is only in memory. */
export function SaveFailed() {
  const { store } = getData();
  if (!useUnsaved()) return null;

  return (
    <div className="notice" role="alert">
      <p>
        <strong>Belum tersimpan di HP.</strong> Data bisa hilang jika aplikasi ditutup.
      </p>
      <button type="button" className="button-secondary" onClick={() => void store.flush()}>
        Coba simpan lagi
      </button>
    </div>
  );
}
