// What leaves the phone (F-32, F-33) and how the coordinator's aggregate is read (F-34).

/** Everything the server receives about a shift: no name, route or reading. */

// The server's limits (backend/src/routes/contributions.ts, services/days.ts).
export const MAX_AGE_DAYS = 30;
export const MAX_ROWS = 500;

const SEVERITY = { green: 0, yellow: 1, red: 2 };
export const worseBand = (a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a);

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
 */
export function shareRows(minutes, now) {
  const earliest = wibDay(now - MAX_AGE_DAYS * 86_400_000);
  const today = wibDay(now);
  const found = new Map();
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

/** One area and hour from GET /api/basecamps/:id/summary. `bands` counts contributors. */
/** The band most contributors reported; a tie goes to the worse one. */
export const mainBand = (bands) =>
  ['yellow', 'green'].reduce((best, band) => (bands[band] > bands[best] ? band : best), 'red');

/** One day as hour (columns) by area (rows). */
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
    (a, b) => SEVERITY[b.band] - SEVERITY[a.band] || atWorst(b) - atWorst(a) || a.areaCell.localeCompare(b.areaCell),
  );

  const all = areas.flatMap((a) => [...a.hours.keys()]);
  const first = Math.min(...all);
  return {
    hours: all.length ? Array.from({ length: Math.max(...all) - first + 1 }, (_, i) => first + i) : [],
    areas: areas.map((a, i) => ({
      ...a,
      label: String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : ''),
    })),
  };
}
