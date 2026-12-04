/** @typedef {'green' | 'yellow' | 'red'} Band */
/** @typedef {Record<Band, number>} BandCounts */

/** From the lowest exposure to the highest. @type {Band[]} */
export const BANDS = ['green', 'yellow', 'red'];

/** F-04: green up to GREEN_MAX, red from RED_MIN. */
export const GREEN_MAX = 15.5;
export const RED_MIN = 55.5;

const round1 = (value) => Math.round(value * 10) / 10;

/** F-04: the band is decided on the value rounded to 1 decimal. @returns {Band} */
export function bandOf(pm25) {
  const value = round1(pm25);
  if (value <= GREEN_MAX) return 'green';
  return value >= RED_MIN ? 'red' : 'yellow';
}

/** Minutes per band. @param {{ band: Band }[]} minutes @returns {BandCounts} */
export function countBands(minutes) {
  const count = { green: 0, yellow: 0, red: 0 };
  for (const minute of minutes) count[minute.band]++;
  return count;
}

/** The number shown to the rider, Indonesian decimal comma: 68,4 */
export const formatPm25 = (value) => round1(value).toFixed(1).replace('.', ',');

// Copy from Design.md. Never write "aman" about a band.
export const BAND_COPY = {
  green: { label: 'Hijau', title: 'Paparan lebih rendah', action: 'Lanjutkan perjalanan' },
  yellow: { label: 'Kuning', title: 'Paparan meningkat', action: 'Pastikan masker terpasang rapat' },
  red: { label: 'Merah', title: 'Paparan tinggi', action: 'Cek masker di titik berhenti aman' },
};

export const MASK_PROMPT_COPY = {
  title: 'Cek maskermu',
  body: 'Rapatkan. Ganti jika lembap, kotor, atau sudah lama dipakai',
};

/** Shown while a shift runs and there is no full minute yet (Flow.md). */
export const COLLECTING_COPY = 'Mengumpulkan data…';
