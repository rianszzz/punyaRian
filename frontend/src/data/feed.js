/**
 * A source of unit readings (Architecture.md): the simulator now, Web Bluetooth later.
 * @typedef {object} Feed
 * @property {(onReading: (reading: import('../domain/reading').Reading) => void) => () => void} start Returns stop().
 * @property {boolean} simulated Drives the "DATA SIMULASI" label (F-05) and is stored with each shift.
 * @property {() => number} [now] Only for a feed with its own clock (accelerated simulator). Default: the phone clock.
 */
export {}; // a module, so that other files can import() the type
