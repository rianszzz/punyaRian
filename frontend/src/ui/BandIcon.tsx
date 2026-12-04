import { BAND_COPY, type Band } from '../domain/bands';

// One distinct shape per band, so the band never relies on colour alone (NF-05).
const SHAPE: Record<Band, string> = {
  green: 'M10 0a10 10 0 1 0 0 20a10 10 0 1 0 0-20z',
  yellow: 'M10 1L20 19H0z',
  red: 'M5.9 0h8.2L20 5.9v8.2L14.1 20H5.9L0 14.1V5.9z',
};
const MARK: Record<Band, string> = {
  green: 'M10 6.6a3.4 3.4 0 1 0 0 6.8a3.4 3.4 0 1 0 0-6.8z',
  yellow: 'M8.8 7h2.4v5.6H8.8zM8.8 14.2h2.4v2.4H8.8z',
  red: 'M8.7 4.8h2.6v6.8H8.7zM8.7 13.2h2.6v2.6H8.7z',
};
const COLOR: Record<Band, string> = { green: 'var(--band-green)', yellow: 'var(--band-yellow)', red: 'var(--band-red)' };

/**
 * `onBand`: the icon sits on its own band colour (dark shape, coloured mark).
 * Otherwise it sits on a neutral surface (band-coloured shape, dark mark).
 */
export function BandIcon({ band, size = 20, onBand = false }: { band: Band; size?: number; onBand?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" role="img" aria-label={BAND_COPY[band].label}>
      <path d={SHAPE[band]} fill={onBand ? 'var(--on-band)' : COLOR[band]} />
      <path d={MARK[band]} fill={onBand ? COLOR[band] : 'var(--on-band)'} />
    </svg>
  );
}
