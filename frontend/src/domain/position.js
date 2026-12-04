/** @typedef {{ lat: number, lon: number }} Position */

/** F-16: no lat/lon means the location was not recorded. @param {Partial<Position> | null} [item] */
export const hasPosition = (item) => item?.lat !== undefined && item?.lon !== undefined;

/** The name of the nth area, from 0: A … Z, then A1, B1 … */
export const areaLabel = (n) => String.fromCharCode(65 + (n % 26)) + (n >= 26 ? Math.floor(n / 26) : '');
