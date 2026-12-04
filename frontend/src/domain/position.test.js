import { describe, expect, it } from 'vitest';
import { areaLabel, hasPosition } from './position';

describe('position', () => {
  it('needs both coordinates, and 0 counts', () => {
    const items = [null, undefined, {}, { lat: 1 }, { lon: 1 }, { lat: 0, lon: 0 }];
    expect(items.map(hasPosition)).toEqual([false, false, false, false, false, true]);
  });

  it('names areas A to Z, then A1', () => {
    expect([0, 25, 26, 27, 52].map(areaLabel)).toEqual(['A', 'Z', 'A1', 'B1', 'A2']);
  });
});
