import { describe, expect, it } from 'vitest';

import { initialMaskCheck, maskCheck } from './maskCheck';

const run = (events, state = initialMaskCheck) => events.reduce(maskCheck, state);
const speed = (t, value = 0) => ({ type: 'speed', speed: value, t });
const band = (t, value) => ({ type: 'band', band: value, t });
/** One fix per second from `from` to `to`, inclusive. */
const stopped = (from, to, value = 0) =>
  Array.from({ length: (to - from) / 1000 + 1 }, (_, i) => speed(from + i * 1000, value));

const red = run([band(0, 'red')]);
const prompted = run(stopped(0, 10_000), red);

describe('safe stop (F-20)', () => {
  it('needs the full 10 s: 9.9 s is not enough', () => {
    const almost = run([...stopped(0, 9000), speed(9900)], red);
    expect(almost.prompt).toBe(false);
    expect(run([speed(10_000)], almost).prompt).toBe(true);
  });

  it('treats just under 2 km/h as stopped and 2 km/h as moving (speed arrives in m/s)', () => {
    expect(run(stopped(0, 10_000, 1.99 / 3.6), red).prompt).toBe(true);
    expect(run(stopped(0, 30_000, 2 / 3.6), red).prompt).toBe(false);
  });

  it('restarts the count after any movement', () => {
    const state = run([...stopped(0, 9000), speed(9500, 3), ...stopped(10_000, 19_000)], red);
    expect(state.prompt).toBe(false);
    expect(run([speed(20_000)], state).prompt).toBe(true);
  });

  it('does not count a silence between fixes as stopped', () => {
    expect(run([speed(0), speed(10_000)], red).prompt).toBe(false);
    expect(run([speed(0), speed(5000), speed(10_000)], red).prompt).toBe(true);
    expect(run([speed(0), speed(5001), speed(10_001)], red).prompt).toBe(false);
  });

  it.each([null, -1, NaN])('never prompts while speed is %s (F-24)', (value) => {
    const events = Array.from({ length: 60 }, (_, i) => speed(i * 1000, value));
    expect(run(events, red).prompt).toBe(false);
  });

  it('restarts the count on an unknown speed', () => {
    expect(run([...stopped(0, 9000), speed(9500, null), speed(10_000)], red).prompt).toBe(false);
  });

  it('never prompts without any position', () => {
    expect(run([band(0, 'red'), band(60_000, 'red')]).prompt).toBe(false);
  });

  it('keeps no speed (F-25): different speeds leave the same state', () => {
    expect(run(stopped(0, 3000, 0.4), red)).toEqual(run(stopped(0, 3000, 0.1), red));
    expect(run([speed(0, 3)], red)).toEqual(run([speed(0, 8)], red));
  });
});

describe('mask prompt (F-21..F-23)', () => {
  it('needs a red band', () => {
    for (const value of ['green', 'yellow', null]) {
      expect(run([band(0, value), ...stopped(0, 20_000)]).prompt).toBe(false);
    }
  });

  it('prompts at once when red arrives during a stop', () => {
    expect(run([...stopped(0, 20_000), band(20_500, 'red')]).prompt).toBe(true);
  });

  it('does not rely on an old stop when red arrives', () => {
    expect(run([...stopped(0, 20_000), band(25_001, 'red')]).prompt).toBe(false);
  });

  it('closes with one dismiss and stays closed for the episode', () => {
    const dismissed = run([{ type: 'dismiss' }], prompted);
    expect(dismissed.prompt).toBe(false);
    expect(
      run([band(11_000, 'red'), speed(11_000), speed(12_000, 5), ...stopped(13_000, 40_000)], dismissed).prompt,
    ).toBe(false);
  });

  it('hides when the rider moves and does not come back in that episode', () => {
    const moved = run([speed(11_000, 2)], prompted);
    expect(moved.prompt).toBe(false);
    expect(run(stopped(12_000, 40_000), moved).prompt).toBe(false);
  });

  it('stays up on an unknown speed (no measured movement)', () => {
    expect(run([speed(11_000, null)], prompted).prompt).toBe(true);
  });

  it.each(['green', 'yellow'])('ends the episode on %s and prompts again on the next red', (value) => {
    const left = run([band(11_000, value)], prompted);
    expect(left.prompt).toBe(false);
    expect(run([speed(11_000), speed(12_000), band(12_000, 'red')], left).prompt).toBe(true);
  });

  it('does not prompt again in the same episode after location is revoked', () => {
    const revoked = run([{ type: 'locationOff' }], prompted);
    expect(revoked.prompt).toBe(false);
    expect(run(stopped(11_000, 40_000), revoked).prompt).toBe(false);
  });

  it('forgets a stop in progress when location is revoked', () => {
    const revoked = run([...stopped(0, 9000), { type: 'locationOff' }], red);
    expect(run([speed(10_000)], revoked).prompt).toBe(false);
    expect(run(stopped(10_000, 20_000), revoked).prompt).toBe(true);
  });

  it('keeps the same episode across a data gap', () => {
    const state = run(
      [{ type: 'dismiss' }, band(11_000, null), band(12_000, 'red'), ...stopped(11_000, 30_000)],
      prompted,
    );
    expect(state.prompt).toBe(false);
  });
});
