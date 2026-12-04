import { browserGeolocation } from './geolocation';
import { createRecorder, type Recorder } from './recorder';
import { createSimulator } from './simulator';
import { createStore, type Store } from './store';

let shared: { store: Store; recorder: Recorder } | null = null;

/** The one store and recorder of the app, shared by all features. */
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
