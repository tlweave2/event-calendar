/**
 * Date helpers for the public embeds.
 *
 * Event dates and times are shown in the organization's time zone (the
 * tenant's `timezone` setting), so a 6 PM event reads 6 PM for every visitor
 * and the server and browser render the same text. When no valid zone is
 * given, the runtime's local time zone is used.
 */
import { tz } from "@date-fns/tz";
import { endOfDay, format, isToday, isTomorrow } from "date-fns";

type DateInput = Date | string | number;
type Timed = { startAt: DateInput; endAt: DateInput | null };

/** Returns the zone if the runtime recognizes it, otherwise undefined. */
export function validTimeZone(zone: string | null | undefined): string | undefined {
  if (!zone) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone });
    return zone;
  } catch {
    return undefined;
  }
}

/** date-fns options that make a call work in the given zone. */
export function inZone(zone?: string) {
  return zone ? { in: tz(zone) } : undefined;
}

/** Format a date in the given zone, e.g. formatInZone(d, "h:mm a", zone). */
export function formatInZone(date: DateInput, pattern: string, zone?: string): string {
  return format(new Date(date), pattern, inZone(zone));
}

/** Calendar day in the given zone as "yyyy-MM-dd", for grouping by day. */
export function dayKey(date: DateInput, zone?: string): string {
  return formatInZone(date, "yyyy-MM-dd", zone);
}

/** "Today", "Tomorrow" or e.g. "Thursday, December 17", in the given zone. */
export function dayLabel(date: DateInput, zone?: string): string {
  const d = new Date(date);
  if (isToday(d, inZone(zone))) return "Today";
  if (isTomorrow(d, inZone(zone))) return "Tomorrow";
  return formatInZone(d, "EEEE, MMMM d", zone);
}

/**
 * True while an event has not finished yet. An event with an end time stays
 * listed until that time; one without an end time stays listed until the end
 * of the day it starts on, in the given zone.
 */
export function isUpcoming(event: Timed, now: Date = new Date(), zone?: string): boolean {
  if (event.endAt) return new Date(event.endAt).getTime() > now.getTime();
  return endOfDay(new Date(event.startAt), inZone(zone)).getTime() >= now.getTime();
}
