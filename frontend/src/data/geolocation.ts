import type { Position } from '../domain/average';

/** speed is metres per second, null when the phone does not know it. */
export type Fix = Position & { speed: number | null };

export type Geo = {
  /** Returns stop(). onError(true) means permission is denied or there is no geolocation. */
  watch(onFix: (fix: Fix) => void, onError: (denied: boolean) => void): () => void;
  /** Triggers the browser permission prompt. False only if location is refused or missing. */
  request(): Promise<boolean>;
};

const PERMISSION_DENIED = 1;

export function browserGeolocation(api: Geolocation | undefined = globalThis.navigator?.geolocation): Geo {
  return {
    watch(onFix, onError) {
      if (!api) {
        onError(true);
        return () => {};
      }
      const id = api.watchPosition(
        ({ coords: { latitude: lat, longitude: lon, speed } }) => {
          if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return onError(false);
          onFix({ lat, lon, speed: speed !== null && speed >= 0 && Number.isFinite(speed) ? speed : null });
        },
        (error) => onError(error.code === PERMISSION_DENIED),
        { enableHighAccuracy: true, maximumAge: 0 },
      );
      return () => api.clearWatch(id);
    },
    request() {
      return new Promise((resolve) => {
        if (!api) return resolve(false);
        api.getCurrentPosition(
          () => resolve(true),
          (error) => resolve(error.code !== PERMISSION_DENIED), // no fix yet is not a refusal
          { timeout: 10_000 },
        );
      });
    },
  };
}
