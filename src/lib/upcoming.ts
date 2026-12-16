/**
 * Helpers for the public "upcoming events" lists.
 *
 * These run in the viewer's browser, so "today" and calendar days follow the
 * viewer's local time zone, matching how the rest of the embed formats times.
 */

type Timed = { startAt: Date | string; endAt: Date | string | null };

/**
 * True while an event has not finished yet. An event with an end time stays
 * listed until that time; one without an end time stays listed until the end
 * of the day it starts on.
 */
export function isUpcoming(event: Timed, now: Date = new Date()): boolean {
  if (event.endAt) return new Date(event.endAt).getTime() > now.getTime();
  const endOfStartDay = new Date(event.startAt);
  endOfStartDay.setHours(23, 59, 59, 999);
  return endOfStartDay.getTime() >= now.getTime();
}

/** Local calendar day as "yyyy-MM-dd", for grouping events by day. */
export function localDayKey(date: Date | string): string {
  const d = new Date(date);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
