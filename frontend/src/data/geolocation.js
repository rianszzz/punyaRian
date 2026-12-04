/** speed is metres per second, null when the phone does not know it. */

const PERMISSION_DENIED = 1;

export function browserGeolocation(api = globalThis.navigator?.geolocation) {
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
