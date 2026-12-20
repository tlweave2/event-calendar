/**
 * Date helpers for the public embeds.
 *
 * Event dates and times are shown in the organization's time zone (see
 * pickTimeZone), so a 6 PM event reads 6 PM for every visitor and the server
 * and browser render the same text. When no zone is given, the runtime's
 * local time zone is used.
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

/**
 * Time zones organizations get without choosing one: new signups were created
 * with America/New_York, and the database column defaults to
 * America/Los_Angeles. A tenant on one of these may never have picked it.
 */
export const UNCHOSEN_DEFAULT_TIME_ZONES: readonly string[] = [
  "America/New_York",
  "America/Los_Angeles",
];

/**
 * The zone to show a tenant's events in:
 *
 * 1. A zone the tenant deliberately chose (anything but the defaults).
 * 2. Otherwise the zone its Google Calendar feed states: an organization's
 *    Google Calendar is almost always set to where it is.
 * 3. Otherwise the saved setting, even if it is a default. Returning nothing
 *    here meant "viewer's local time", but server-rendered pages (the event
 *    detail page, .ics files) have no viewer: they fell back to the server's
 *    zone, UTC, and showed times hours off from the calendar list.
 *
 * Undefined only when neither the setting nor the feed is a valid zone.
 */
export function pickTimeZone(
  setting: string | null | undefined,
  feedZone: string | null | undefined,
): string | undefined {
  const saved = validTimeZone(setting);
  if (saved && !UNCHOSEN_DEFAULT_TIME_ZONES.includes(saved)) return saved;
  return validTimeZone(feedZone) ?? saved;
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

/**
 * Drops events that ended more than a day ago, for sending upcoming-only lists
 * from the server. The day's margin means no event a visitor's browser would
 * still show is dropped, whatever the viewer's time zone; the browser does the
 * exact filtering with isUpcoming.
 */
export function withoutLongPastEvents<T extends Timed>(
  events: T[],
  zone?: string,
  now: Date = new Date(),
): T[] {
  const cutoff = new Date(now.getTime() - 86_400_000);
  return events.filter((e) => isUpcoming(e, cutoff, zone));
}
