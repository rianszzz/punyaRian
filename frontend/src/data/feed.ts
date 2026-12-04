import type { Reading } from '../domain/reading';

/** A source of unit readings (Architecture.md): the simulator now, Web Bluetooth later. */
export type Feed = {
  /** Returns stop(). */
  start(onReading: (reading: Reading) => void): () => void;
  /** Drives the "DATA SIMULASI" label (F-05) and is stored with each shift. */
  simulated: boolean;
  /** Only for a feed with its own clock (accelerated simulator). Default: the phone clock. */
  now?(): number;
};
