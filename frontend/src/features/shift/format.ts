import { BAND_COPY, type Band } from '../../domain/bands';

export const BANDS: Band[] = ['green', 'yellow', 'red'];
export type BandCounts = Record<Band, number>;

// Not Intl for the time: id-ID writes 07.15, the design writes 07:15.
export const clock = (t: number) => new Date(t).toTimeString().slice(0, 5);

const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });
export const longDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short' });

/** Local midnight, `back` calendar days before `now`. */
export function dayStart(now: number, back = 0) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - back);
  return date.getTime();
}

export function dayName(t: number, now = Date.now()) {
  if (dayStart(t) === dayStart(now)) return 'Hari ini';
  if (dayStart(t) === dayStart(now, 1)) return 'Kemarin';
  return shortDate.format(t);
}

export function duration(ms: number) {
  const minutes = Math.max(0, Math.round(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return hours ? `${hours}j ${String(minutes % 60).padStart(2, '0')}m` : `${minutes}m`;
}

/** F-17: 5 decimals. A decimal point, so it can be pasted into a map. */
export const coord = (value: number) => value.toFixed(5);

export const bandsText = (counts: BandCounts) =>
  BANDS.map((band) => `${BAND_COPY[band].label} ${counts[band]} menit`).join(', ');
