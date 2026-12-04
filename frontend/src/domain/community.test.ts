import { describe, expect, it } from 'vitest';
import type { Minute } from './average';
import type { Band } from './bands';
import { areaCell, heatmap, mainBand, shareRows, wibDay, type Cell } from './community';

const NOW = Date.parse('2026-12-04T12:00:00+07:00');
const at = (iso: string) => Date.parse(`${iso}+07:00`);

/** lat or lon null: not recorded. */
function minute(t: number, band: Band = 'green', lat: number | null = -6.3712, lon: number | null = 106.8341): Minute {
  const base = { t, pm25Raw: 20, pm25: 10, pm10: 30, temp: 31, rh: 70, band };
  return lat === null || lon === null ? base : { ...base, lat, lon };
}

describe('area cell', () => {
  it.each([
    [-6.3712, 106.8341, '-6.37,106.83'],
    [-6.376, 106.836, '-6.38,106.84'],
    [-6.3749, 106.8349, '-6.37,106.83'],
    [-0.004, -0.004, '0.00,0.00'],
    [-0.006, 0.006, '-0.01,0.01'],
    [6.376, -106.836, '6.38,-106.84'],
    [-6, 106, '-6.00,106.00'],
  ])('%s, %s is %s', (lat, lon, expected) => expect(areaCell(lat, lon)).toBe(expected));
});

describe('share rows', () => {
  it('contains the WIB date, hour, cell and band, and nothing else', () => {
    const { rows } = shareRows([minute(at('2026-12-04T07:15:30'), 'yellow')], NOW);
    expect(rows).toStrictEqual([{ day: '2026-12-04', hour: 7, areaCell: '-6.37,106.83', band: 'yellow' }]);
  });

  it('turns the date at midnight WIB, not at UTC midnight', () => {
    const { rows } = shareRows(
      [minute(Date.parse('2026-12-02T16:59:59Z')), minute(Date.parse('2026-12-02T17:00:00Z'))],
      NOW,
    );
    expect(rows.map(({ day, hour }) => [day, hour])).toEqual([
      ['2026-12-02', 23],
      ['2026-12-03', 0],
    ]);
    // 06:59 WIB is still the previous day in UTC.
    expect(wibDay(Date.parse('2026-12-03T23:59:00Z'))).toBe('2026-12-04');
  });

  it.each([
    [['green', 'red', 'yellow'], 'red'],
    [['red', 'green'], 'red'],
    [['green', 'yellow', 'green'], 'yellow'],
    [['green', 'green'], 'green'],
  ] as [Band[], Band][])('keeps the worst band of %j', (bands, worst) => {
    const { rows } = shareRows(bands.map((band, i) => minute(at('2026-12-04T07:00:00') + i * 60_000, band)), NOW);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.band).toBe(worst);
  });

  it('has one row per day, hour and cell, in that order', () => {
    const { rows } = shareRows(
      [
        minute(at('2026-12-04T08:00:00'), 'red'),
        minute(at('2026-12-04T07:59:00'), 'green', -6.39),
        minute(at('2026-12-04T07:00:00')),
        minute(at('2026-12-03T09:00:00')),
      ],
      NOW,
    );
    expect(rows.map((r) => `${r.day} ${r.hour} ${r.areaCell}`)).toEqual([
      '2026-12-03 9 -6.37,106.83',
      '2026-12-04 7 -6.37,106.83',
      '2026-12-04 7 -6.39,106.83',
      '2026-12-04 8 -6.37,106.83',
    ]);
  });

  it('leaves out minutes without location, and counts them', () => {
    const t = at('2026-12-04T07:00:00');
    const half: Minute = { ...minute(t, 'red', null), lat: -6.37 };
    const result = shareRows([minute(t, 'red', null), half, minute(t + 60_000, 'green')], NOW);
    expect(result.rows).toEqual([{ day: '2026-12-04', hour: 7, areaCell: '-6.37,106.83', band: 'green' }]);
    expect(result.noLocation).toBe(2);
    expect(shareRows([minute(t, 'red', null)], NOW).rows).toEqual([]);
  });

  it('keeps the 30 days back to today (WIB) and nothing older or later', () => {
    const { rows, outOfRange } = shareRows(
      [
        minute(at('2026-11-03T23:59:00')), // 31 days back
        minute(at('2026-11-04T00:00:00')), // 30 days back
        minute(at('2026-12-04T23:59:00')), // later today
        minute(at('2026-12-05T00:00:00')), // tomorrow: the server would refuse the whole request
      ],
      NOW,
    );
    expect(rows.map((r) => r.day)).toEqual(['2026-11-04', '2026-12-04']);
    expect(outOfRange).toBe(2);
  });
});

const cell = (hour: number, areaCell: string, bands: Partial<Record<Band, number>>, day = '2026-12-03'): Cell => {
  const all = { green: 0, yellow: 0, red: 0, ...bands };
  return { day, hour, areaCell, contributors: all.green + all.yellow + all.red, bands: all };
};

describe('coordinator heatmap', () => {
  it.each([
    [{ green: 3, yellow: 0, red: 0 }, 'green'],
    [{ green: 2, yellow: 1, red: 0 }, 'green'],
    [{ green: 1, yellow: 2, red: 1 }, 'yellow'],
    [{ green: 2, yellow: 0, red: 2 }, 'red'], // a tie goes to the worse one
    [{ green: 2, yellow: 2, red: 0 }, 'yellow'],
    [{ green: 1, yellow: 1, red: 1 }, 'red'],
  ] as [Record<Band, number>, Band][])('%j reads %s', (bands, expected) => expect(mainBand(bands)).toBe(expected));

  it('lays out one day by hour and area, worst area first, with gaps left empty', () => {
    const { hours, areas } = heatmap(
      [
        cell(6, '-6.37,106.84', { green: 3 }),
        cell(9, '-6.37,106.84', { yellow: 4 }),
        cell(7, '-6.38,106.83', { red: 6 }),
        cell(8, '-6.38,106.83', { green: 3 }),
        cell(5, '-6.36,106.81', { red: 3 }, '2026-12-02'),
      ],
      '2026-12-03',
    );
    expect(hours).toEqual([6, 7, 8, 9]);
    expect(areas.map((a) => [a.label, a.areaCell, a.band, a.fewest, a.most])).toEqual([
      ['A', '-6.38,106.83', 'red', 3, 6],
      ['B', '-6.37,106.84', 'yellow', 3, 4],
    ]);
    expect(areas[0]!.hours.has(6)).toBe(false);
  });

  it('is empty for a day without cells', () => {
    expect(heatmap([], '2026-12-03')).toEqual({ hours: [], areas: [] });
  });
});
