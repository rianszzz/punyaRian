import { describe, expect, it } from 'vitest';
import type { Minute } from './average';
import { bandOf } from './bands';
import { CELL_DEG, hotspotsOf, peakOf, summarize } from './summary';

const minute = (index: number, pm25: number, at?: [number, number]): Minute => ({
  t: index * 60_000,
  pm25Raw: pm25,
  pm25,
  pm10: pm25,
  temp: 30,
  rh: 70,
  band: bandOf(pm25),
  ...(at && { lat: at[0], lon: at[1] }),
});

/** A point inside grid cell (row, col), as fractions of the cell. */
const inCell = (row: number, col: number, fy = 0.5, fx = 0.5): [number, number] => [
  (row + fy) * CELL_DEG,
  (col + fx) * CELL_DEG,
];

describe('peak location (F-16)', () => {
  it('takes the highest minute with its own position', () => {
    const minutes = [minute(0, 10, [-6.1, 106.1]), minute(1, 70, [-6.2, 106.2]), minute(2, 60, [-6.3, 106.3])];
    expect(peakOf(minutes)).toEqual({ t: 60_000, pm25: 70, lat: -6.2, lon: 106.2 });
  });

  it('gives a tie to the earliest minute, whatever the input order', () => {
    const minutes = [minute(2, 70, [-6.3, 106.3]), minute(0, 10), minute(1, 70, [-6.2, 106.2])];
    expect(peakOf(minutes)).toMatchObject({ t: 60_000, lat: -6.2 });
  });

  it('does not borrow another position when the peak has none', () => {
    expect(peakOf([minute(0, 20, [-6.1, 106.1]), minute(1, 70)])).toEqual({ t: 60_000, pm25: 70 });
  });

  it('is null for an empty shift', () => {
    expect(peakOf([])).toBeNull();
  });
});

describe('shift summary (F-13)', () => {
  it('counts minutes per band and orders the series by time', () => {
    const summary = summarize([minute(2, 60), minute(0, 10), minute(1, 15.5), minute(3, 15.6)]);
    expect(summary.totalMinutes).toBe(4);
    expect(summary.bandMinutes).toEqual({ green: 2, yellow: 1, red: 1 });
    expect(summary.series.map((m) => m.t)).toEqual([0, 60_000, 120_000, 180_000]);
    expect(summary.peak).toEqual({ t: 120_000, pm25: 60 });
    expect(summary.hotspots).toEqual([]);
  });

  it('handles an empty shift', () => {
    expect(summarize([])).toEqual({
      totalMinutes: 0,
      bandMinutes: { green: 0, yellow: 0, red: 0 },
      peak: null,
      series: [],
      hotspots: [],
    });
  });
});

describe('hotspots (F-14)', () => {
  it('uses cells of about 200 m', () => {
    expect(CELL_DEG * 111_320).toBeGreaterThan(190);
    expect(CELL_DEG * 111_320).toBeLessThan(210);
  });

  it('groups by cell and ranks by average, not by single peak', () => {
    const [row, col] = [-3546, 59350]; // around Depok
    const result = hotspotsOf([
      minute(0, 90, inCell(row, col, 0.05, 0.05)),
      minute(1, 10, inCell(row, col, 0.95, 0.95)), // same cell, average 50
      minute(2, 60, inCell(row, col + 1)),
      minute(3, 56, inCell(row, col + 1)), // average 58
      minute(4, 20, inCell(row + 1, col)),
      minute(5, 200), // no position: ignored
    ]);
    expect(result.map((h) => [h.label, h.pm25, h.minutes, h.band])).toEqual([
      ['A', 58, 2, 'red'],
      ['B', 50, 2, 'yellow'],
      ['C', 20, 1, 'yellow'],
    ]);
    expect(result[0]!.bandMinutes).toEqual({ green: 0, yellow: 0, red: 2 });
    expect(result[1]!.bandMinutes).toEqual({ green: 1, yellow: 0, red: 1 });
    expect(result[1]!.lat).toBeCloseTo((row + 0.5) * CELL_DEG, 9);
    expect(result[1]!.lon).toBeCloseTo((col + 0.5) * CELL_DEG, 9);
  });

  it('gives a tie to the cell visited first and keeps labels beyond Z', () => {
    const minutes = Array.from({ length: 28 }, (_, i) => minute(i, 30, inCell(-3546, 59350 + i)));
    const result = hotspotsOf([...minutes].reverse());
    expect(result[0]!.lon).toBeCloseTo(59350.5 * CELL_DEG, 9);
    expect([result[25]!.label, result[26]!.label, result[27]!.label]).toEqual(['Z', 'A1', 'B1']);
  });
});
