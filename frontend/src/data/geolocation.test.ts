import { describe, expect, it, vi } from 'vitest';
import { browserGeolocation } from './geolocation';

function fakeApi() {
  const api = {
    watchPosition: vi.fn((_ok: PositionCallback, _fail?: PositionErrorCallback | null) => 7),
    clearWatch: vi.fn(),
    getCurrentPosition: vi.fn((_ok: PositionCallback, _fail?: PositionErrorCallback | null) => {}),
  };
  const emit = (latitude: number, longitude: number, speed: number | null) =>
    api.watchPosition.mock.calls[0]![0]({ coords: { latitude, longitude, speed } } as GeolocationPosition);
  const fail = (code: number) => api.watchPosition.mock.calls[0]![1]!({ code } as GeolocationPositionError);
  return { api, emit, fail, geo: browserGeolocation(api as unknown as Geolocation) };
}

describe('browserGeolocation', () => {
  it('passes position and speed, and stops watching', () => {
    const { api, emit, geo } = fakeApi();
    const onFix = vi.fn();
    const stop = geo.watch(onFix, vi.fn());
    emit(-6.2, 106.8, 3.5);
    emit(-6.2, 106.8, null);
    emit(-6.2, 106.8, -1);
    emit(-6.2, 106.8, NaN);
    expect(onFix.mock.calls.map(([fix]) => fix.speed)).toEqual([3.5, null, null, null]);
    expect(onFix.mock.calls[0]![0]).toEqual({ lat: -6.2, lon: 106.8, speed: 3.5 });
    stop();
    expect(api.clearWatch).toHaveBeenCalledWith(7);
  });

  it('rejects impossible coordinates', () => {
    const { emit, geo } = fakeApi();
    const onFix = vi.fn();
    const onError = vi.fn();
    geo.watch(onFix, onError);
    emit(91, 0, 0);
    emit(0, NaN, 0);
    expect(onFix).not.toHaveBeenCalled();
    expect(onError.mock.calls).toEqual([[false], [false]]);
  });

  it('tells denial apart from other errors', () => {
    const { fail, geo } = fakeApi();
    const onError = vi.fn();
    geo.watch(vi.fn(), onError);
    fail(1);
    fail(2);
    expect(onError.mock.calls).toEqual([[true], [false]]);
  });

  it.each([
    [1, false],
    [3, true],
  ])('request() with error code %d resolves %s', async (code, expected) => {
    const { api, geo } = fakeApi();
    api.getCurrentPosition.mockImplementation((_ok, fail) => fail!({ code } as GeolocationPositionError));
    expect(await geo.request()).toBe(expected);
  });

  it('works without a geolocation API', async () => {
    const geo = browserGeolocation(undefined);
    const onError = vi.fn();
    geo.watch(vi.fn(), onError)();
    expect(onError).toHaveBeenCalledWith(true);
    expect(await geo.request()).toBe(false);
  });
});
