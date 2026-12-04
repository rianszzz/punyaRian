import { browserGeolocation } from './geolocation';
import { createRecorder } from './recorder';
import { createSimulator } from './simulator';
import { createStore } from './store';

let shared = null;

/**
 * The one store and recorder of the app, shared by all features.
 * @returns {{ store: import('./store').Store, recorder: import('./recorder').Recorder }}
 */
export function getData() {
  if (!shared) {
    const store = createStore();
    shared = {
      store,
      recorder: createRecorder({ store, feed: createSimulator(), geolocation: browserGeolocation() }),
    };
    // Ask the browser not to evict the shift log; refusal changes nothing else.
    void globalThis.navigator?.storage?.persist?.().catch(() => {});
  }
  return shared;
}
