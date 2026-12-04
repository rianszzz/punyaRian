import { useEffect, useRef, useState } from 'react';
import type { Recorder } from '../../data/recorder';

/** F-15: delete everything on this phone, behind an in-page confirmation. */
export function DeleteData({
  running,
  shiftCount,
  recorder,
  onDone,
}: {
  running: boolean;
  shiftCount: number | null;
  recorder: Recorder;
  onDone: () => void;
}) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'deleting'>('idle');
  const [result, setResult] = useState<'done' | 'failed' | null>(null);
  const open = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const was = useRef(step);

  // Focus follows the swap: to "Batal" (the safe choice), then back to the button.
  useEffect(() => {
    if (step === 'confirm') {
      cancel.current?.focus();
      cancel.current?.scrollIntoView?.({ block: 'nearest' }); // clear of the dock (scroll-margin)
    } else if (step === 'idle' && was.current !== 'idle') {
      open.current?.focus();
    }
    was.current = step;
  }, [step]);

  async function remove() {
    setStep('deleting');
    try {
      await recorder.deleteAll();
      setResult('done');
    } catch {
      setResult('failed');
    }
    setStep('idle');
    onDone();
  }

  return (
    <section className="settings-card settings-data">
      <div className="settings-head">
        <h2>Data Lokal (IndexedDB)</h2>
        <span>{shiftCount === null ? '' : `${shiftCount} shift tersimpan`}</span>
      </div>
      <p>Hapus satu shift di Riwayat atau bersihkan seluruh data di HP ini.</p>

      {step === 'idle' ? (
        <button
          ref={open}
          type="button"
          className="button-secondary"
          onClick={() => {
            setResult(null);
            setStep('confirm');
          }}
        >
          Hapus Semua Data Lokal
        </button>
      ) : (
        <div
          className="settings-confirm"
          role="group"
          aria-labelledby="delete-question"
          onKeyDown={(event) => event.key === 'Escape' && step === 'confirm' && setStep('idle')}
        >
          <p id="delete-question">
            <strong>Hapus semua shift, rekaman lokasi, dan persetujuan di HP ini?</strong> Tidak bisa dibatalkan.
            {running && ' Shift yang sedang berjalan akan dihentikan.'} Ringkasan yang sudah dibagikan ke server tidak
            ikut terhapus.
          </p>
          <button
            type="button"
            className="button-primary"
            disabled={step === 'deleting'}
            onClick={() => void remove()}
          >
            {step === 'deleting' ? 'Menghapus…' : 'Ya, hapus semua'}
          </button>
          <button
            ref={cancel}
            type="button"
            className="button-secondary"
            disabled={step === 'deleting'}
            onClick={() => setStep('idle')}
          >
            Batal
          </button>
        </div>
      )}

      {result === 'done' && <p role="status">Semua data lokal sudah dihapus.</p>}
      {result === 'failed' && <p role="alert">Gagal menghapus data. Coba lagi.</p>}
    </section>
  );
}
