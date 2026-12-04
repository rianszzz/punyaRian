/** One record from the unit (F-01), stamped with the phone clock (epoch ms). */
export type Reading = { t: number; pm25: number; pm10: number; temp: number; rh: number };

// PM up to the PMS5003 maximum (effective range is 0-500), temperature per the AHT20 range.
// The record format carries no checksum: the device drops bad sensor frames itself.
const LIMITS = { pm25: [0, 1000], pm10: [0, 1000], temp: [-40, 85], rh: [0, 100] } as const;

/** Accepts a record object or its JSON text. Returns null for anything invalid. */
export function parseRecord(input: unknown, t: number): Reading | null {
  let record = input;
  if (typeof input === 'string') {
    try {
      record = JSON.parse(input);
    } catch {
      return null;
    }
  }
  if (typeof record !== 'object' || record === null || !Number.isFinite(t)) return null;

  const reading = { t, pm25: 0, pm10: 0, temp: 0, rh: 0 };
  for (const key of Object.keys(LIMITS) as (keyof typeof LIMITS)[]) {
    const value = (record as Record<string, unknown>)[key];
    const [min, max] = LIMITS[key];
    if (typeof value !== 'number' || !(value >= min && value <= max)) return null;
    reading[key] = value;
  }
  return reading;
}
