/**
 * Date helpers for the public embeds.
 *
 * Event dates and times are shown and entered in the organization's time zone
 * (see pickTimeZone), so a 6 PM event reads 6 PM for every visitor and the
 * server and browser render the same text. When no zone is given, the
 * runtime's local time zone is used.
 */
import { TZDate, tz } from "@date-fns/tz";
import { addDays, endOfDay, format, isToday, isTomorrow } from "date-fns";

type DateInput = Date | string | number;
type Timed = { startAt: DateInput; endAt: DateInput | null; dateOnly?: boolean | null };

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
 * The zone to show and enter a tenant's events in: the zone the tenant saved,
 * else (only if that is not a valid zone) the zone its Google Calendar feed
 * states, else undefined (the runtime's local zone).
 */
export function pickTimeZone(
  setting: string | null | undefined,
  feedZone: string | null | undefined,
): string | undefined {
  return validTimeZone(setting) ?? validTimeZone(feedZone);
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
 * of the day it starts on, in the given zone. An event with no set time
 * stays listed until the end of its last day (endAt, when it spans several
 * days, else startAt).
 */
export function isUpcoming(event: Timed, now: Date = new Date(), zone?: string): boolean {
  if (event.dateOnly) {
    return endOfDay(new Date(event.endAt ?? event.startAt), inZone(zone)).getTime() >= now.getTime();
  }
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

const INPUT_PATTERN = "yyyy-MM-dd'T'HH:mm";

/**
 * A date as a datetime-local input value ("2026-12-19T20:30") in the given
 * zone, so the form shows the time as the organization's calendar does.
 */
export function toZonedInput(date: DateInput | null | undefined, zone?: string): string {
  return date ? formatInZone(date, INPUT_PATTERN, zone) : "";
}

/** A date as a date input value ("2026-12-19") in the given zone. */
export function toZonedDateInput(date: DateInput | null | undefined, zone?: string): string {
  return date ? formatInZone(date, "yyyy-MM-dd", zone) : "";
}

/**
 * Reads a datetime-local value ("2026-12-19T20:30") as a wall-clock time in
 * the given zone and returns the instant. A date-only value ("2026-12-19")
 * means midnight that day. Without a zone it is read in the runtime's local
 * zone. A value that already carries an offset or "Z" is returned as that
 * instant.
 */
export function fromZonedInput(value: string, zone?: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(value.trim());
  if (!m) return new Date(value);
  const [y, mo, d, h, mi, sec] = m.slice(1).map((n) => Number(n ?? 0));
  if (!zone) return new Date(y, mo - 1, d, h, mi, sec);
  return new Date(new TZDate(y, mo - 1, d, h, mi, sec, zone).getTime());
}

/** Removes the time-of-day part from a date-fns pattern, e.g. "MMM d · h:mm a" → "MMM d". */
export function withoutTime(pattern: string): string {
  return pattern.replace(/\s*[·,@-]?\s*h:mm\s*a/g, "").trim();
}

/**
 * Formats an event's start with the given pattern, leaving out the time for
 * events with no set time.
 */
export function formatEventStart(
  event: { startAt: DateInput; dateOnly?: boolean | null },
  pattern: string,
  zone?: string,
): string {
  const effectivePattern = event.dateOnly ? withoutTime(pattern) : pattern;
  if (!effectivePattern) return "";
  return formatInZone(event.startAt, effectivePattern, zone);
}

/**
 * The time part of an event: "7:00 PM", "7:00 PM – 9:00 PM", or for an event
 * with no set time "" (one day) or "Through Jun 12" (several days).
 */
export function eventTimeRange(event: Timed, zone?: string): string {
  if (event.dateOnly) {
    if (event.endAt && dayKey(event.endAt, zone) !== dayKey(event.startAt, zone)) {
      return `Through ${formatInZone(event.endAt, "MMM d", zone)}`;
    }
    return "";
  }
  const start = formatInZone(event.startAt, "h:mm a", zone);
  return event.endAt ? `${start} – ${formatInZone(event.endAt, "h:mm a", zone)}` : start;
}

/** "20261219": an event's local day as an iCalendar / Google Calendar date. */
export function icalDate(date: DateInput, zone?: string): string {
  return formatInZone(date, "yyyyMMdd", zone);
}

/**
 * The day after an event's last day ("20261220"): iCalendar and Google
 * Calendar need an exclusive end for an event that has a date but no time.
 */
export function icalDateOnlyEnd(
  event: { startAt: DateInput; endAt?: DateInput | null },
  zone?: string,
): string {
  return icalDate(addDays(new Date(event.endAt ?? event.startAt), 1, inZone(zone)), zone);
}

/**
 * The last day of a date-only calendar feed event, from its exclusive end
 * (iCalendar's DTEND is the day after the last day): null for a one-day event.
 */
export function feedDateOnlyLastDay(start: Date, exclusiveEnd: Date | null): Date | null {
  if (!exclusiveEnd) return null;
  const lastDay = new Date(exclusiveEnd.getTime() - 86_400_000);
  return lastDay.getTime() - start.getTime() >= 43_200_000 ? lastDay : null;
}

/**
 * Converts a start field's value when "No set time" is switched: a
 * datetime-local value keeps just its date, and a date gets a noon
 * placeholder time for the user to change.
 */
export function switchStartInput(value: string, dateOnly: boolean): string {
  const date = value.slice(0, 10);
  if (!date) return "";
  return dateOnly ? date : `${date}T12:00`;
}
