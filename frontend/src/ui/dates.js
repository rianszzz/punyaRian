// Not Intl for the time: id-ID writes 07.15, the design writes 07:15.
export const clock = (t) => new Date(t).toTimeString().slice(0, 5);

const shortDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' });

/** Local midnight, `back` calendar days before `now`. */
export function dayStart(now, back = 0) {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - back);
  return date.getTime();
}

export function dayName(t, now = Date.now()) {
  if (dayStart(t) === dayStart(now)) return 'Hari ini';
  if (dayStart(t) === dayStart(now, 1)) return 'Kemarin';
  return shortDate.format(t);
}
