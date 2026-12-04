import { BANDS } from '../../domain/bands';
import { BandIcon } from '../../ui/BandIcon';
import { bandsText } from './format';
import './shift.css';

/** Share of minutes per band. The numbers are in the accessible name. */
export function BandBar({ counts, className = '' }) {
  return (
    <div className={`sh-bar ${className}`} role="img" aria-label={`Proporsi band: ${bandsText(counts)}`}>
      {BANDS.filter((band) => counts[band] > 0).map((band) => (
        <span key={band} data-band={band} style={{ flexGrow: counts[band] }} />
      ))}
    </div>
  );
}

/** For a neutral surface next to the band's name (so the icon is silent): dark shape in light mode, as designed. */
export function NeutralBandIcon({ band }) {
  return (
    <span className="sh-neutral-icon" data-band={band} aria-hidden="true">
      <BandIcon band={band} size={18} />
    </span>
  );
}

// ui/icons has no trash can. Geometry from draw_icon() in design/build.py.
export const TrashIcon = () => (
  <svg
    width="20"
    height="20"
    viewBox="0 0 20 20"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d="M3.2 4.8h13.6M7.2 4.6V2.4h5.6v2.2" />
    <rect x="4.8" y="5.2" width="10.4" height="12.4" rx="3" />
  </svg>
);
