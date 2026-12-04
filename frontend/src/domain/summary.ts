import type { Minute } from './average';
import { bandOf, type Band } from './bands';

/** F-16: no lat/lon means the location was not recorded for that minute. */
export type Peak = { t: number; pm25: number; lat?: number; lon?: number };

/** About 200 m per side near the equator (F-14). */
export const CELL_DEG = 0.0018;

export type Hotspot = {
  /** "A" is the worst cell: shown as "Area A". */
  label: string;
  /** Cell centre. */
  lat: number;
  lon: number;
  pm25: number;
  band: Band;
  minutes: number;
  bandMinutes: Record<Band, number>;
};

export type ShiftSummary = {
  totalMinutes: number;
  bandMinutes: Record<Band, number>;
  peak: Peak | null;
  /** Minutes in time order, for the chart. */
  series: Minute[];
  /** Highest average first. Empty without location. */
  hotspots: Hotspot[];
};

const byTime = (minutes: readonly Minute[]) => [...minutes].sort((a, b) => a.t - b.t);

function countBands(minutes: readonly Minute[]): Record<Band, number> {
  const count = { green: 0, yellow: 0, red: 0 };
  for (const minute of minutes) count[minute.band]++;
  return count;
}

/** Highest 1-minute average; the earliest wins a tie (F-16). */
export function peakOf(minutes: readonly Minute[]): Peak | null {
  let best: Minute | null = null;
  for (const minute of byTime(minutes)) if (!best || minute.pm25 > best.pm25) best = minute;
  if (!best) return null;
  const { t, pm25, lat, lon } = best;
  return lat === undefined || lon === undefined ? { t, pm25 } : { t, pm25, lat, lon };
}

export function hotspotsOf(minutes: readonly Minute[]): Hotspot[] {
  const cells = new Map<string, { row: number; col: number; minutes: Minute[] }>();
  for (const minute of byTime(minutes)) {
    if (minute.lat === undefined || minute.lon === undefined) continue;
    const row = Math.floor(minute.lat / CELL_DEG);
    const col = Math.floor(minute.lon / CELL_DEG);
    const key = `${row}:${col}`;
    const cell = cells.get(key) ?? { row, col, minutes: [] };
    cell.minutes.push(minute);
    cells.set(key, cell);
  }
  return [...cells.values()]
    .map((cell) => ({ ...cell, pm25: cell.minutes.reduce((sum, m) => sum + m.pm25, 0) / cell.minutes.length }))
    .sort((a, b) => b.pm25 - a.pm25) // stable: the cell visited first wins a tie
    .map((cell, i) => ({
      label: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ''),
      lat: (cell.row + 0.5) * CELL_DEG,
      lon: (cell.col + 0.5) * CELL_DEG,
      pm25: cell.pm25,
      band: bandOf(cell.pm25),
      minutes: cell.minutes.length,
      bandMinutes: countBands(cell.minutes),
    }));
}

export function summarize(minutes: readonly Minute[]): ShiftSummary {
  return {
    totalMinutes: minutes.length,
    bandMinutes: countBands(minutes),
    peak: peakOf(minutes),
    series: byTime(minutes),
    hotspots: hotspotsOf(minutes),
  };
}
