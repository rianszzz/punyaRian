import { bandOf, type Band } from './bands';
import { correctPm25 } from './correction';
import type { Reading } from './reading';

export const MINUTE_MS = 60_000;
/** A window with fewer 1 Hz samples (dropouts, a short last minute) is not a minute: dropped. */
export const MIN_SAMPLES = 30;

export type Position = { lat: number; lon: number };
export type Sample = Reading & Partial<Position>;

/** One logged minute. `t` is the window start; pm25 is corrected, pm25Raw is as received. */
export type Minute = {
  t: number;
  pm25Raw: number;
  pm25: number;
  pm10: number;
  temp: number;
  rh: number;
  band: Band;
  lat?: number;
  lon?: number;
};

function toMinute(t: number, samples: Sample[]): Minute {
  const mean = (pick: (s: Sample) => number) => samples.reduce((sum, s) => sum + pick(s), 0) / samples.length;
  const pm25 = mean((s) => correctPm25(s.pm25, s.rh));
  const minute: Minute = {
    t,
    pm25Raw: mean((s) => s.pm25),
    pm25,
    pm10: mean((s) => s.pm10),
    temp: mean((s) => s.temp),
    rh: mean((s) => s.rh),
    band: bandOf(pm25),
  };
  // The minute is placed where the rider last was during it.
  const located = samples.findLast((s) => s.lat !== undefined && s.lon !== undefined);
  return located ? { ...minute, lat: located.lat, lon: located.lon } : minute;
}

/** 1-minute windows counted from `anchor` (F-03). */
export function createAverager(anchor: number) {
  let start = anchor;
  let samples: Sample[] = [];

  const close = () => {
    const minute = samples.length >= MIN_SAMPLES ? toMinute(start, samples) : null;
    samples = [];
    return minute;
  };

  return {
    /** Returns the previous minute when this sample falls outside its window. */
    add(sample: Sample): Minute | null {
      let done: Minute | null = null;
      if (sample.t < start || sample.t >= start + MINUTE_MS) {
        done = close();
        // A phone clock set backwards starts a new grid rather than stalling.
        start = sample.t < start ? sample.t : start + Math.floor((sample.t - start) / MINUTE_MS) * MINUTE_MS;
      }
      samples.push(sample);
      return done;
    },
    /** The partial last minute, or null if it is too short. */
    finish: close,
    /** Location consent revoked: drop positions not yet written. */
    forgetLocation() {
      samples = samples.map(({ lat, lon, ...reading }) => reading);
    },
  };
}
