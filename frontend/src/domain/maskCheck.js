/** F-20: below 2 km/h. Geolocation speed is in metres per second. */
const STOP_SPEED_KMH = 2;
export const STOP_SPEED_MPS = STOP_SPEED_KMH / 3.6;
const STOP_DURATION_MS = 10_000;
/** A longer silence between fixes breaks "continuously": we do not know what happened. */
const MAX_FIX_GAP_MS = 5_000;

export const MASK_RULE_COPY = `Muncul setelah berhenti ≥${STOP_DURATION_MS / 1000} detik (<${STOP_SPEED_KMH} km/jam).`;

/** Holds times only. Speed is never kept (F-25). */

export const initialMaskCheck = {
  band: null,
  stopSince: null,
  lastSlowAt: null,
  reminded: false,
  prompt: false,
};

export function maskCheck(state, event) {
  if (event.type === 'dismiss') return { ...state, prompt: false };
  // Location consent revoked: forget the stop, but not that this red episode was already reminded.
  if (event.type === 'locationOff') return { ...initialMaskCheck, band: state.band, reminded: state.reminded };

  let next;
  if (event.type === 'speed') {
    const { speed, t } = event;
    const slow = speed !== null && speed >= 0 && speed < STOP_SPEED_MPS;
    if (!slow) {
      // Measured movement hides the prompt. An unknown speed only restarts the count (F-24).
      const moving = speed !== null && speed >= STOP_SPEED_MPS;
      return { ...state, stopSince: null, lastSlowAt: null, prompt: state.prompt && !moving };
    }
    const continuous = state.lastSlowAt !== null && t - state.lastSlowAt <= MAX_FIX_GAP_MS;
    next = { ...state, stopSince: continuous ? state.stopSince : t, lastSlowAt: t };
  } else {
    next = { ...state, band: event.band };
    // Leaving red ends the episode. No band (data gap) does not.
    if (event.band === 'green' || event.band === 'yellow') return { ...next, reminded: false, prompt: false };
  }

  const { stopSince, lastSlowAt } = next;
  const stopped =
    stopSince !== null &&
    lastSlowAt !== null &&
    lastSlowAt - stopSince >= STOP_DURATION_MS &&
    event.t - lastSlowAt <= MAX_FIX_GAP_MS;

  return next.band === 'red' && stopped && !next.reminded ? { ...next, reminded: true, prompt: true } : next;
}
