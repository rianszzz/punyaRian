/**
 * Humidity correction (F-02): Barkjohn et al. 2021, AMT 14, 4617, Eq. 10.
 * The paper fitted it to 24 h averages from PurpleAir sensors (PMS5003, cf_1, A/B mean);
 * it has not been fitted to our unit or to short averages.
 */
export function correctPm25(pm25Cf1: number, rh: number): number {
  return Math.max(0, 0.524 * pm25Cf1 - 0.0862 * rh + 5.75);
}
