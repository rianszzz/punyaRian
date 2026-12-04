// What leaves the phone (F-32, F-33) and how the coordinator's aggregate is read (F-34).

import { BANDS } from './bands';
import { areaLabel, hasPosition } from './position';

/**
 * Everything the server receives about a shift: no name, route or reading.
 * @typedef {{ day: string, hour: number, areaCell: string, band: import('./bands').Band }} ShareRow
 */
/**
 * One area and hour of a basecamp summary. `bands` counts contributors.
 * @typedef {{ day: string, hour: number, areaCell: string, contributors: number,
 *   bands: import('./bands').BandCounts }} Cell
 */
/**
 * "A" is the worst area of the day. `hours` holds only hours with enough contributors. `fewest` and
 * `most` are per hour, never a sum: the same rider can be in several hours.
 * @typedef {{ label: string, areaCell: string, hours: Map<number, Cell & { band: import('./bands').Band }>,
 *   band: import('./bands').Band, fewest: number, most: number }} Area
 */

// Mirrored from the server (backend/src/routes/, backend/src/services/). Change both together.
export const MIN_CONTRIBUTORS = 3;
export const MAX_AGE_DAYS = 30;
export const MAX_ROWS = 500;
export const INVITE_CODE_LENGTH = 10;
/** What the server accepts as typed: the code, with room for spaces or dashes. */
export const INVITE_INPUT_MAX_LENGTH = 32;
export const NAME_MAX_LENGTH = 60;

const severity = (band) => BANDS.indexOf(band);
const worseBand = (a, b) => (severity(b) > severity(a) ? b : a);

/** WIB is UTC+7 all year: the UTC fields of the shifted instant are the WIB ones. */
const wibIso = (t) => new Date(t + 7 * 3_600_000).toISOString();
export const wibDay = (t) => wibIso(t).slice(0, 10);

const coordinate = (value) => {
  const text = value.toFixed(2);
  return text === '-0.00' ? '0.00' : text; // spelled as the server stores it
};
/** About 1 km per side. */
export const areaCell = (lat, lon) => `${coordinate(lat)},${coordinate(lon)}`;

/**
 * One row per WIB date, hour and area, keeping the worst band. Left out: minutes without
 * location, and dates the server refuses (older than 30 days, or after today).
 * @param {import('./average').Minute[]} minutes
 * @returns {{ rows: ShareRow[], noLocation: number, outOfRange: number }}
 */
export function shareRows(minutes, now) {
  const earliest = wibDay(now - MAX_AGE_DAYS * 86_400_000);
  const today = wibDay(now);
  const found = new Map();
  let noLocation = 0;
  let outOfRange = 0;

  for (const minute of minutes) {
    const { t, lat, lon, band } = minute;
    if (!hasPosition(minute)) {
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
    found.set(key, {
      day,
      hour: Number(iso.slice(11, 13)),
      areaCell: cell,
      band: seen ? worseBand(seen.band, band) : band,
    });
  }

  const rows = [...found].sort(([a], [b]) => a.localeCompare(b)).map(([, row]) => row);
  return { rows, noLocation, outOfRange };
}

/**
 * The band most contributors reported; a tie goes to the worse one.
 * @param {import('./bands').BandCounts} bands
 * @returns {import('./bands').Band}
 */
export const mainBand = (bands) => BANDS.toReversed().reduce((best, band) => (bands[band] > bands[best] ? band : best));

/**
 * One day as hour (columns) by area (rows).
 * @param {Cell[]} cells
 * @returns {{ hours: number[], areas: Area[] }}
 */
export function heatmap(cells, day) {
  const byArea = new Map();
  for (const cell of cells) {
    if (cell.day !== day) continue;
    const hours = byArea.get(cell.areaCell) ?? new Map();
    hours.set(cell.hour, { ...cell, band: mainBand(cell.bands) });
    byArea.set(cell.areaCell, hours);
  }

  const areas = [...byArea].map(([areaCell, hours]) => {
    const values = [...hours.values()];
    const band = values.reduce((worst, v) => worseBand(worst, v.band), 'green');
    const counts = values.map((v) => v.contributors);
    return { areaCell, hours, band, fewest: Math.min(...counts), most: Math.max(...counts) };
  });
  const atWorst = (a) => [...a.hours.values()].filter((v) => v.band === a.band).length;
  areas.sort(
    (a, b) => severity(b.band) - severity(a.band) || atWorst(b) - atWorst(a) || a.areaCell.localeCompare(b.areaCell),
  );

  const all = areas.flatMap((a) => [...a.hours.keys()]);
  const first = Math.min(...all);
  return {
    hours: all.length ? Array.from({ length: Math.max(...all) - first + 1 }, (_, i) => first + i) : [],
    areas: areas.map((a, i) => ({ ...a, label: areaLabel(i) })),
  };
}
