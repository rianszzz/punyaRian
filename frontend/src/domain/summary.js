import { bandOf, countBands } from './bands';
import { areaLabel, hasPosition } from './position';

/** @typedef {{ t: number, pm25: number, lat?: number, lon?: number }} Peak */
/**
 * "A" is the worst cell; lat/lon are the cell centre.
 * @typedef {{ label: string, lat: number, lon: number, pm25: number, band: import('./bands').Band,
 *   minutes: number, bandMinutes: import('./bands').BandCounts }} Hotspot
 */
/**
 * `series` is in time order. `hotspots` has the highest average first and is empty without location.
 * @typedef {{ totalMinutes: number, bandMinutes: import('./bands').BandCounts, peak: Peak | null,
 *   series: import('./average').Minute[], hotspots: Hotspot[] }} ShiftSummary
 */

/** About 200 m per side near the equator (F-14). */
export const CELL_DEG = 0.0018;

const byTime = (minutes) => [...minutes].sort((a, b) => a.t - b.t);

/**
 * Highest 1-minute average; the earliest wins a tie (F-16).
 * @param {import('./average').Minute[]} minutes
 * @returns {Peak | null}
 */
export function peakOf(minutes) {
  let best = null;
  for (const minute of byTime(minutes)) if (!best || minute.pm25 > best.pm25) best = minute;
  if (!best) return null;
  const { t, pm25, lat, lon } = best;
  return hasPosition(best) ? { t, pm25, lat, lon } : { t, pm25 };
}

/** @param {import('./average').Minute[]} minutes @returns {Hotspot[]} */
export function hotspotsOf(minutes) {
  const cells = new Map();
  for (const minute of byTime(minutes)) {
    if (!hasPosition(minute)) continue;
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
      label: areaLabel(i),
      lat: (cell.row + 0.5) * CELL_DEG,
      lon: (cell.col + 0.5) * CELL_DEG,
      pm25: cell.pm25,
      band: bandOf(cell.pm25),
      minutes: cell.minutes.length,
      bandMinutes: countBands(cell.minutes),
    }));
}

/** @param {import('./average').Minute[]} minutes @returns {ShiftSummary} */
export function summarize(minutes) {
  return {
    totalMinutes: minutes.length,
    bandMinutes: countBands(minutes),
    peak: peakOf(minutes),
    series: byTime(minutes),
    hotspots: hotspotsOf(minutes),
  };
}
