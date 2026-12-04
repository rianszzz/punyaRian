import { useRecorder } from './useRecorder';

/** Shown while something is only in memory (snapshot.saveFailed, or `failed` from a direct store call). */
export function SaveFailed({ failed = false, onSaved }: { failed?: boolean; onSaved?: () => void }) {
  const { snapshot, recorder } = useRecorder();
  if (!snapshot.saveFailed && !failed) return null;

  const retry = () =>
    recorder.retrySave().then(
      (saved) => saved && onSaved?.(),
      () => {}, // still unsaved: the notice stays
    );

  return (
    <div className="notice" role="alert">
      <p>
        <strong>Belum tersimpan di HP.</strong> Data bisa hilang jika aplikasi ditutup.
      </p>
      <button type="button" className="button-secondary" onClick={retry}>
        Coba simpan lagi
      </button>
    </div>
  );
}
