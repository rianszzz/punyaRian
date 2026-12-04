import { parseRecord } from '../domain/reading';
import type { Feed } from './feed';

// Target corrected PM2.5 per minute: green, yellow, red, red, yellow, green, then again.
const PHASES = [10, 35, 70, 80, 30, 8];
/** A throttled background tab catches up at most this many seconds. */
const MAX_CATCH_UP = 120;

/** Pseudo-random 0..1, a pure function of (seed, i). */
function noise(seed: number, i: number): number {
  let x = Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(i + 1, 0xc2b2ae35);
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return ((x ^ (x >>> 16)) >>> 0) / 2 ** 32;
}

/** The unit record at `second` of a run. Invented data, not a measurement. */
export function simulatedRecord(seed: number, second: number) {
  const jitter = (channel: number, span: number) => (noise(seed, second * 3 + channel) - 0.5) * 2 * span;
  const rh = Math.round(72 + jitter(0, 4));
  const target = PHASES[Math.floor(second / 60) % PHASES.length]! + jitter(1, 3);
  // Inverse of the F-02 correction, as whole µg/m³ like the sensor reports.
  const pm25 = Math.round((target + 0.0862 * rh - 5.75) / 0.524);
  return { pm25, pm10: Math.round(pm25 * 1.35), temp: Math.round((31 + jitter(2, 1)) * 10) / 10, rh };
}

/**
 * 1 record per simulated second. `speed` 60 plays a minute per real second.
 * Same seed, same values.
 */
export function createSimulator({ seed = 1, speed = 1 }: { seed?: number; speed?: number } = {}): Feed {
  if (!(speed > 0 && Number.isFinite(speed))) throw new RangeError('speed must be a positive number');
  let startedAt: number | null = null;

  return {
    simulated: true,
    now: () => (startedAt === null ? Date.now() : Math.round(startedAt + (Date.now() - startedAt) * speed)),
    start(onReading) {
      const origin = Date.now();
      startedAt = origin;
      let sent = 0;
      let stopped = false;
      const timer = setInterval(
        () => {
          const due = Math.floor(((Date.now() - origin) * speed) / 1000);
          for (let n = Math.max(sent + 1, due - MAX_CATCH_UP + 1); n <= due && !stopped; n++) {
            const reading = parseRecord(simulatedRecord(seed, n), origin + n * 1000);
            if (reading) onReading(reading);
          }
          sent = Math.max(sent, due);
        },
        Math.max(4, 1000 / speed),
      );
      return () => {
        stopped = true;
        startedAt = null;
        clearInterval(timer);
      };
    },
  };
}
