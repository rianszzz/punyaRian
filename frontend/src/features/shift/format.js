import { BAND_COPY, BANDS } from '../../domain/bands';

export const longDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

export function duration(ms) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}j ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

/** F-17: 5 decimals. A decimal point, so it can be pasted into a map. */
export const coord = (value) => value.toFixed(5);

export const bandsText = (counts) => BANDS.map((band) => `${BAND_COPY[band].label} ${counts[band]} menit`).join(', ');
