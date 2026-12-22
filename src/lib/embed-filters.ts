/**
 * Date-range filters and day grouping for the public calendar embed.
 * Everything works in the organization's time zone (see event-time.ts).
 */
import { addDays, endOfDay, endOfMonth, getDay, startOfDay } from "date-fns";
import { dayKey, inZone } from "./event-time";

type DateInput = Date | string | number;
type Timed = { startAt: DateInput; endAt: DateInput | null; dateOnly?: boolean | null };

export type DateRange = "all" | "today" | "weekend" | "week" | "month";

export const DATE_RANGES: { value: DateRange; label: string }[] = [
  { value: "all", label: "All upcoming" },
  { value: "today", label: "Today" },
  { value: "weekend", label: "This weekend" },
  { value: "week", label: "Next 7 days" },
  { value: "month", label: "This month" },
];

/** The [start, end] window a range covers, or null for "all". */
export function rangeWindow(
  range: DateRange,
  now: Date = new Date(),
  zone?: string,
): { start: Date; end: Date } | null {
  const win = zonedWindow(range, now, zone);
  return win && { start: new Date(win.start.getTime()), end: new Date(win.end.getTime()) };
}

function zonedWindow(range: DateRange, now: Date, zone?: string): { start: Date; end: Date } | null {
  const opts = inZone(zone);
  const today = startOfDay(now, opts);
  switch (range) {
    case "all":
      return null;
    case "today":
      return { start: today, end: endOfDay(now, opts) };
    case "week":
      return { start: today, end: endOfDay(addDays(today, 6, opts), opts) };
    case "month":
      return { start: today, end: endOfMonth(now, opts) };
    case "weekend": {
      // 0 = Sunday … 6 = Saturday, read in the organization's zone.
      const weekday = getDay(now, opts);
      if (weekday === 0) return { start: today, end: endOfDay(now, opts) };
      if (weekday === 6) return { start: today, end: endOfDay(addDays(today, 1, opts), opts) };
      const saturday = addDays(today, 6 - weekday, opts);
      return { start: startOfDay(saturday, opts), end: endOfDay(addDays(saturday, 1, opts), opts) };
    }
  }
}

/** When an event is over, for overlap checks: its end, or the end of its (last) day. */
function eventEnd(event: Timed, zone?: string): Date {
  const opts = inZone(zone);
  if (event.dateOnly) return endOfDay(new Date(event.endAt ?? event.startAt), opts);
  if (event.endAt) return new Date(event.endAt);
  return endOfDay(new Date(event.startAt), opts);
}

/** True when any part of the event falls inside the range. */
export function inDateRange(event: Timed, range: DateRange, now: Date = new Date(), zone?: string): boolean {
  const win = rangeWindow(range, now, zone);
  if (!win) return true;
  const start = new Date(event.startAt).getTime();
  return start <= win.end.getTime() && eventEnd(event, zone).getTime() >= win.start.getTime();
}

/**
 * Groups events by the day they show under: their start day, or today for an
 * event that started earlier and is still going. Keeps the given order.
 */
export function groupByDay<T extends Timed>(
  events: T[],
  now: Date = new Date(),
  zone?: string,
): { key: string; date: Date; events: T[] }[] {
  const todayKey = dayKey(now, zone);
  const groups = new Map<string, { key: string; date: Date; events: T[] }>();
  for (const event of events) {
    let key = dayKey(event.startAt, zone);
    let date = new Date(event.startAt);
    if (key < todayKey) {
      key = todayKey;
      date = now;
    }
    if (!groups.has(key)) groups.set(key, { key, date, events: [] });
    groups.get(key)!.events.push(event);
  }
  return [...groups.values()].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}
