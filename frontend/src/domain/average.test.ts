import { describe, expect, it } from 'vitest';
import { createAverager, MIN_SAMPLES, type Sample } from './average';

const T0 = 1_000_000;
const sample = (second: number, over: Partial<Sample> = {}): Sample => ({
  t: T0 + second * 1000,
  pm25: 100,
  pm10: 120,
  temp: 30,
  rh: 70,
  ...over,
});

function feed(averager: ReturnType<typeof createAverager>, from: number, to: number, over: Partial<Sample> = {}) {
  const done = [];
  for (let s = from; s < to; s++) {
    const minute = averager.add(sample(s, over));
    if (minute) done.push(minute);
  }
  return done;
}

describe('1-minute average (F-03)', () => {
  it('closes only when a sample reaches the next window', () => {
    const averager = createAverager(T0);
    expect(feed(averager, 0, 60)).toEqual([]);
    const minute = averager.add(sample(60));
    expect(minute).toMatchObject({ t: T0, pm25Raw: 100, pm10: 120, temp: 30, rh: 70, band: 'yellow' });
    expect(minute!.pm25).toBeCloseTo(52.116, 10);
  });

  it('averages corrected values, not the correction of the average', () => {
    const averager = createAverager(T0);
    // half clipped to 0 (raw 0, RH 100), half 52.116: mean of corrected is 26.058
    feed(averager, 0, 30, { pm25: 0, rh: 100 });
    feed(averager, 30, 60);
    const minute = averager.finish()!;
    expect(minute.pm25).toBeCloseTo(26.058, 10);
    expect(minute.pm25Raw).toBe(50);
    expect(minute.rh).toBe(85);
  });

  it('keeps a partial last minute only with enough samples', () => {
    const short = createAverager(T0);
    feed(short, 0, MIN_SAMPLES - 1);
    expect(short.finish()).toBeNull();

    const enough = createAverager(T0);
    feed(enough, 0, MIN_SAMPLES);
    expect(enough.finish()).toMatchObject({ t: T0 });
    expect(enough.finish()).toBeNull();
  });

  it('stays on the minute grid across a gap and drops sparse windows', () => {
    const averager = createAverager(T0);
    feed(averager, 0, 60);
    expect(averager.add(sample(200))).toMatchObject({ t: T0 });
    feed(averager, 201, 240); // 40 samples in window 3
    expect(averager.add(sample(240))).toMatchObject({ t: T0 + 180_000 });
    expect(averager.add(sample(300))).toBeNull(); // window 4 had one sample
  });

  it('restarts the grid if the phone clock is set back', () => {
    const averager = createAverager(T0);
    feed(averager, 0, 40);
    expect(averager.add(sample(-3600))).toMatchObject({ t: T0 });
    feed(averager, -3599, -3540);
    expect(averager.add(sample(-3540))).toMatchObject({ t: T0 - 3_600_000 });
  });

  it('places the minute at the last known position', () => {
    const averager = createAverager(T0);
    feed(averager, 0, 20, { lat: -6.1, lon: 106.1 });
    feed(averager, 20, 40, { lat: -6.2, lon: 106.2 });
    feed(averager, 40, 60);
    expect(averager.finish()).toMatchObject({ lat: -6.2, lon: 106.2 });
  });

  it('can forget positions not yet written', () => {
    const averager = createAverager(T0);
    feed(averager, 0, 60, { lat: -6.1, lon: 106.1 });
    averager.forgetLocation();
    const minute = averager.finish()!;
    expect(minute).not.toHaveProperty('lat');
    expect(minute).not.toHaveProperty('lon');
  });
});
