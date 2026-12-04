/** Contributions older than this many days before today are rejected and not summarised. */
export const MAX_AGE_DAYS = 30;

/** Calendar date (YYYY-MM-DD) in WIB, which is UTC+7 all year. */
export const wibDay = (now = Date.now()) => new Date(now + 7 * 3_600_000).toISOString().slice(0, 10);

export const earliestDay = (now = Date.now()) => wibDay(now - MAX_AGE_DAYS * 86_400_000);
