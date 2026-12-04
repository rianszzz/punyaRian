import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAverager } from '../domain/average';
import { parseRecord, type Reading } from '../domain/reading';
import { createSimulator, simulatedRecord } from './simulator';

const T0 = Date.UTC(2026, 11, 4);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => vi.useRealTimers());

function collect(options: Parameters<typeof createSimulator>[0], ms: number) {
  vi.setSystemTime(T0);
  const readings: Reading[] = [];
  const stop = createSimulator(options).start((r) => readings.push(r));
  vi.advanceTimersByTime(ms);
  stop();
  return readings;
}

describe('simulator', () => {
  it('is flagged as simulated and emits 1 record per second stamped with the clock', () => {
    expect(createSimulator().simulated).toBe(true);
    const readings = collect({}, 5000);
    expect(readings.map((r) => r.t - T0)).toEqual([1000, 2000, 3000, 4000, 5000]);
  });

  it('is deterministic per seed', () => {
    expect(collect({ seed: 7 }, 60_000)).toEqual(collect({ seed: 7 }, 60_000));
    expect(collect({ seed: 7 }, 60_000)).not.toEqual(collect({ seed: 8 }, 60_000));
  });

  it('produces records the parser accepts', () => {
    for (let second = 0; second < 720; second++) {
      expect(parseRecord(simulatedRecord(3, second), T0)).not.toBeNull();
    }
  });

  it.each([1, 2, 42, 1234])('visits all three bands within one 6 minute cycle (seed %d)', (seed) => {
    const averager = createAverager(T0);
    const bands = collect({ seed }, 361_000).flatMap((r) => averager.add(r)?.band ?? []);
    expect(bands).toEqual(['green', 'yellow', 'red', 'red', 'yellow', 'green']);
  });

  it('runs the same sequence on an accelerated clock', () => {
    const real = collect({ seed: 5 }, 120_000);
    const fast = collect({ seed: 5, speed: 60 }, 2000);
    expect(fast.length).toBeGreaterThanOrEqual(119);
    expect(fast.slice(0, 119)).toEqual(real.slice(0, 119));
  });

  it('reports the accelerated time while running', () => {
    const simulator = createSimulator({ speed: 60 });
    const stop = simulator.start(() => {});
    vi.advanceTimersByTime(1000);
    expect(simulator.now!()).toBe(T0 + 60_000);
    stop();
    expect(simulator.now!()).toBe(Date.now());
  });

  it('stops at once, even from inside a callback', () => {
    let count = 0;
    const stop: () => void = createSimulator({ speed: 1000 }).start(() => {
      count++;
      stop();
    });
    vi.advanceTimersByTime(1000);
    expect(count).toBe(1);
  });

  it('rejects a speed that is not positive', () => {
    expect(() => createSimulator({ speed: 0 })).toThrow(RangeError);
  });
});
