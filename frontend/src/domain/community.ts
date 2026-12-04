// What leaves the phone (F-32, F-33) and how the coordinator's aggregate is read (F-34).
import type { Minute } from './average';
import type { Band } from './bands';

/** Everything the server receives about a shift: no name, route or reading. */
export type ShareRow = { day: string; hour: number; areaCell: string; band: Band };

// The server's limits (backend/src/routes/contributions.ts, services/days.ts).
export const MAX_AGE_DAYS = 30;
export const MAX_ROWS = 500;

const SEVERITY: Record<Band, number> = { green: 0, yellow: 1, red: 2 };
export const worseBand = (a: Band, b: Band): Band => (SEVERITY[b] > SEVERITY[a] ? b : a);

/** WIB is UTC+7 all year: the UTC fields of the shifted instant are the WIB ones. */
const wibIso = (t: number) => new Date(t + 7 * 3_600_000).toISOString();
export const wibDay = (t: number) => wibIso(t).slice(0, 10);

const coordinate = (value: number) => {
  const text = value.toFixed(2);
  return text === '-0.00' ? '0.00' : text; // spelled as the server stores it
};
/** About 1 km per side. */
export const areaCell = (lat: number, lon: number) => `${coordinate(lat)},${coordinate(lon)}`;

/**
 * One row per WIB date, hour and area, keeping the worst band. Left out: minutes without
 * location, and dates the server refuses (older than 30 days, or after today).
 */
export function shareRows(minutes: readonly Minute[], now: number) {
  const earliest = wibDay(now - MAX_AGE_DAYS * 86_400_000);
  const today = wibDay(now);
  const found = new Map<string, ShareRow>();
  let noLocation = 0;
  let outOfRange = 0;

  for (const { t, lat, lon, band } of minutes) {
    if (lat === undefined || lon === undefined) {
      noLocation++;
      continue;
    }
    const iso = wibIso(t);
    const day = iso.slice(0, 10);
    if (day < earliest || day > today) {
      outOfRange++;
      continue;
    }
    const cell = areaCell(lat, lon);
    const key = `${iso.slice(0, 13)} ${cell}`;
    const seen = found.get(key);
    found.set(key, { day, hour: Number(iso.slice(11, 13)), areaCell: cell, band: seen ? worseBand(seen.band, band) : band });
  }

  const rows = [...found].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
  return { rows, noLocation, outOfRange };
}

/** One area and hour from GET /api/basecamps/:id/summary. `bands` counts contributors. */
export type Cell = {
  day: string;
  hour: number;
  areaCell: string;
  contributors: number;
  bands: Record<Band, number>;
};

/** The band most contributors reported; a tie goes to the worse one. */
export const mainBand = (bands: Record<Band, number>): Band =>
  (['yellow', 'green'] as const).reduce<Band>((best, band) => (bands[band] > bands[best] ? band : best), 'red');

export type Area = {
  /** "A" is the worst area of the chosen day. */
  label: string;
  areaCell: string;
  /** Only hours with enough contributors. */
  hours: Map<number, Cell & { band: Band }>;
  /** The highest hourly band of the day. */
  band: Band;
  /** Range per hour. Never a sum: the same rider can be in several hours. */
  fewest: number;
  most: number;
};

/** One day as hour (columns) by area (rows). */
export function heatmap(cells: readonly Cell[], day: string): { hours: number[]; areas: Area[] } {
  const byArea = new Map<string, Area['hours']>();
  for (const cell of cells) {
    if (cell.day !== day) continue;
    const hours = byArea.get(cell.areaCell) ?? new Map();
    hours.set(cell.hour, { ...cell, band: mainBand(cell.bands) });
    byArea.set(cell.areaCell, hours);
  }

  const areas = [...byArea].map(([areaCell, hours]) => {
    const values = [...hours.values()];
    const band = values.reduce<Band>((worst, v) => worseBand(worst, v.band), 'green');
    const counts = values.map((v) => v.contributors);
    return { areaCell, hours, band, fewest: Math.min(...counts), most: Math.max(...counts) };
  });
  const atWorst = (a: (typeof areas)[number]) => [...a.hours.values()].filter((v) => v.band === a.band).length;
  areas.sort(
    (a, b) => SEVERITY[b.band] - SEVERITY[a.band] || atWorst(b) - atWorst(a) || a.areaCell.localeCompare(b.areaCell),
  );

  const all = areas.flatMap((a) => [...a.hours.keys()]);
  const first = Math.min(...all);
  return {
    hours: all.length ? Array.from({ length: Math.max(...all) - first + 1 }, (_, i) => first + i) : [],
    areas: areas.map((a, i) => ({ ...a, label: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : '') })),
  };
}
