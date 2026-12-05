import { describe, expect, it } from 'vitest';
import { parseRecord } from './reading';

const ok = { pm25: 40, pm10: 55, temp: 31.5, rh: 70 };

describe('parseRecord (F-01)', () => {
  it('stamps a valid record with the phone time', () => {
    expect(parseRecord(ok, 1000)).toEqual({ t: 1000, ...ok });
    expect(parseRecord(JSON.stringify(ok), 1000)).toEqual({ t: 1000, ...ok });
  });

  it('drops unknown fields, including a time sent by the unit', () => {
    expect(parseRecord({ ...ok, t: 5, name: 'x' }, 1000)).toEqual({ t: 1000, ...ok });
  });

  it('accepts the range limits', () => {
    expect(parseRecord({ pm25: 0, pm10: 1000, temp: -40, rh: 100 }, 1)).not.toBeNull();
  });

  it.each([
    ['not an object', 5],
    ['null', null],
    ['an array', [1, 2, 3, 4]],
    ['broken JSON', '{"pm25":1'],
    ['JSON that is not an object', '"hi"'],
    ['a missing field', { pm25: 1, pm10: 1, temp: 1 }],
    ['a string number', { ...ok, pm25: '40' }],
    ['NaN', { ...ok, pm25: NaN }],
    ['Infinity', { ...ok, pm10: Infinity }],
    ['negative PM', { ...ok, pm25: -1 }],
    ['PM above the sensor maximum', { ...ok, pm25: 1001 }],
    ['RH above 100', { ...ok, rh: 100.1 }],
    ['negative RH', { ...ok, rh: -1 }],
    ['impossible temperature', { ...ok, temp: 90 }],
  ])('rejects %s', (_, input) => {
    expect(parseRecord(input, 1000)).toBeNull();
  });

  it('rejects an invalid phone time', () => {
    expect(parseRecord(ok, NaN)).toBeNull();
  });
});
