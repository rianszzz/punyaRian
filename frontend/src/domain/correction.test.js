import { describe, expect, it } from 'vitest';
import { correctPm25 } from './correction';

describe('correctPm25 (F-02)', () => {
  // By hand: 0.524*100 = 52.4; 0.0862*70 = 6.034; 52.4 - 6.034 + 5.75 = 52.116
  it.each([
    [100, 70, 52.116],
    [20, 50, 11.92], // 10.48 - 4.31 + 5.75
    [0, 0, 5.75],
  ])('pm25 %d at RH %d gives %d', (pm25, rh, expected) => {
    expect(correctPm25(pm25, rh)).toBeCloseTo(expected, 10);
  });

  it('never goes below zero', () => {
    expect(correctPm25(0, 100)).toBe(0); // 5.75 - 8.62
  });
});
