import { useLayoutEffect, useRef } from 'react';
import { formatPm25, MASK_PROMPT_COPY } from '../../domain/bands';
import { BandIcon } from '../../ui/BandIcon';
import { CheckIcon, MaskIcon } from '../../ui/icons';
import { useRecorder } from '../../ui/useRecorder';
import './mask-prompt.css';

const CHECKS = ['Klip hidung rapat', 'Celah pipi tertutup', 'Ganti bila lembap'];

/** The recorder decides when (F-20..F-24); this only shows it and reports the close. */
export function MaskPrompt() {
  const { snapshot, recorder } = useRecorder();
  if (!snapshot.maskPrompt) return null;
  return <Prompt pm25={snapshot.current?.pm25} simulated={snapshot.simulated} dismiss={recorder.dismissPrompt} />;
}

function Prompt({ pm25, simulated, dismiss }: { pm25?: number; simulated: boolean; dismiss: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  // A modal <dialog> moves focus to its button, handles Escape and Android back, and
  // returns focus on close. Layout effect: close() must run before the node is removed.
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      className="mask-prompt"
      role="alertdialog"
      aria-labelledby="mask-title"
      aria-describedby="mask-body"
      // The close event is queued: ignore one left over from a dialog that has been reopened.
      onClose={(event) => !event.currentTarget.open && dismiss()}
    >
      <div className="mask-panel">
        <div className="mask-top">
          <p className="mask-pill">BERHENTI TERDETEKSI</p>
          {simulated && <p className="sim-badge">DATA SIMULASI</p>}
        </div>

        <div className="mask-emblem" aria-hidden="true">
          <MaskIcon />
          <BandIcon band="red" size={44} onBand />
        </div>

        <p className="mask-pill mask-band">
          <span aria-hidden="true">
            <BandIcon band="red" onBand />
          </span>
          BAND MERAH{pm25 === undefined ? '' : ` • ${formatPm25(pm25)} µg/m³`}
        </p>
        <h2 id="mask-title">{MASK_PROMPT_COPY.title}</h2>

        <div className="mask-card">
          <p id="mask-body">{MASK_PROMPT_COPY.body}</p>
          <ul>
            {CHECKS.map((check) => (
              <li key={check}>
                <span>
                  <CheckIcon />
                </span>
                {check}
              </li>
            ))}
          </ul>
        </div>

        <p className="mask-note">
          Muncul setelah berhenti ≥10 detik (&lt;2 km/jam).
          <br />
          Kecepatan tidak disimpan.
        </p>

        <button type="button" className="button-primary" onClick={dismiss}>
          Tutup
        </button>
      </div>
    </dialog>
  );
}
