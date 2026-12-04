export type Band = 'green' | 'yellow' | 'red';

export const round1 = (value: number) => Math.round(value * 10) / 10;

/** F-04: the band is decided on the value rounded to 1 decimal. */
export function bandOf(pm25: number): Band {
  const value = round1(pm25);
  if (value <= 15.5) return 'green';
  return value >= 55.5 ? 'red' : 'yellow';
}

/** The number shown to the rider, Indonesian decimal comma: 68,4 */
export const formatPm25 = (value: number) => round1(value).toFixed(1).replace('.', ',');

// Copy from Design.md. Never write "aman" about a band.
export const BAND_COPY: Record<Band, { label: string; title: string; action: string }> = {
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
