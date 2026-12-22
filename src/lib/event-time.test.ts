import { test } from "node:test";
import assert from "node:assert/strict";
import { addWeeks } from "date-fns";
import {
  dayKey,
  dayLabel,
  formatInZone,
  inZone,
  fromZonedInput,
  toZonedInput,
  isUpcoming,
  pickTimeZone,
  validTimeZone,
  withoutLongPastEvents,
  withoutTime,
  formatEventStart,
  eventTimeRange,
  icalDate,
  icalDateOnlyEnd,
  toZonedDateInput,
  feedDateOnlyLastDay,
} from "./event-time";

// The test script runs with TZ=UTC, so these also prove the zone argument,
// not the machine's time zone, decides the result.
const NY = "America/New_York";
const now = new Date("2026-12-16T15:00:00Z"); // 10 AM Wed Dec 16 in New York

// Holiday Lantern Paint & Sip: Thu Dec 17, 6–8 PM in New York.
const lantern = { startAt: new Date("2026-12-17T23:00:00Z"), endAt: new Date("2026-12-18T01:00:00Z") };

test("formats times in the organization's zone", () => {
  assert.equal(formatInZone(lantern.startAt, "EEEE, MMMM d h:mm a", NY), "Thursday, December 17 6:00 PM");
  assert.equal(formatInZone(lantern.endAt, "h:mm a", NY), "8:00 PM");
});

test("groups late-evening events under their local day", () => {
  // 8 PM Dec 17 in New York is already Dec 18 in UTC.
  assert.equal(dayKey("2026-12-18T01:00:00Z", NY), "2026-12-17");
  assert.equal(dayKey("2026-12-18T01:00:00Z"), "2026-12-18");
});

test("labels days relative to today in the organization's zone", () => {
  // Real "today" is used, so build dates relative to it.
  const startOfTodayNY = new Date(`${dayKey(new Date(), NY)}T12:00:00-05:00`);
  const tomorrowNY = new Date(startOfTodayNY.getTime() + 86_400_000);
  assert.equal(dayLabel(startOfTodayNY, NY), "Today");
  assert.equal(dayLabel(tomorrowNY, NY), "Tomorrow");
  assert.equal(dayLabel("2026-01-01T17:00:00Z", NY), "Thursday, January 1");
});

test("an event that has ended is not upcoming", () => {
  assert.equal(
    isUpcoming({ startAt: new Date("2026-12-15T23:00:00Z"), endAt: new Date("2026-12-16T01:00:00Z") }, now, NY),
    false,
  );
});

test("an event in progress stays upcoming until it ends", () => {
  assert.equal(
    isUpcoming({ startAt: new Date("2026-12-16T14:00:00Z"), endAt: new Date("2026-12-16T16:00:00Z") }, now, NY),
    true,
  );
});

test("a future event is upcoming, including serialized dates", () => {
  assert.equal(isUpcoming(lantern, now, NY), true);
  assert.equal(isUpcoming({ startAt: "2026-12-17T23:00:00.000Z", endAt: "2026-12-18T01:00:00.000Z" }, now, NY), true);
});

test("an event without an end time stays listed until midnight in the organization's zone", () => {
  const sevenPmNY = { startAt: new Date("2026-12-17T00:00:00Z"), endAt: null }; // 7 PM Dec 16 NY
  // 11:30 PM Dec 16 in New York: still listed, though it is Dec 17 in UTC.
  assert.equal(isUpcoming(sevenPmNY, new Date("2026-12-17T04:30:00Z"), NY), true);
  // 12:30 AM Dec 17 in New York: gone.
  assert.equal(isUpcoming(sevenPmNY, new Date("2026-12-17T05:30:00Z"), NY), false);
});

test("validTimeZone accepts real zones and rejects others", () => {
  assert.equal(validTimeZone(NY), NY);
  assert.equal(validTimeZone("Not/AZone"), undefined);
  assert.equal(validTimeZone(null), undefined);
});

test("pickTimeZone: the saved zone is used, defaults included", () => {
  assert.equal(pickTimeZone("America/Chicago", "America/New_York"), "America/Chicago");
  assert.equal(pickTimeZone("America/New_York", "America/Denver"), "America/New_York");
  assert.equal(pickTimeZone("America/New_York", null), "America/New_York");
  assert.equal(pickTimeZone("Pacific/Auckland", null), "Pacific/Auckland");
});

test("pickTimeZone: an invalid setting uses the feed zone, else the runtime's zone", () => {
  assert.equal(pickTimeZone("Bogus/Zone", "America/New_York"), "America/New_York");
  assert.equal(pickTimeZone("Bogus/Zone", null), undefined);
  assert.equal(pickTimeZone(null, "Not/AZone"), undefined);
});

test("a New York evening event reads the same day on a UTC server", () => {
  // 8:30 PM EST on Dec 19 is 01:30 UTC on Dec 20.
  const start = new Date("2026-12-20T01:30:00Z");
  const zone = pickTimeZone("America/New_York", null);
  assert.equal(formatInZone(start, "MMMM d h:mm a", zone), "December 19 8:30 PM");
});

test("fromZonedInput reads a form time in the organization's zone", () => {
  assert.equal(
    fromZonedInput("2026-12-19T20:30", "America/New_York").toISOString(),
    "2026-12-20T01:30:00.000Z",
  );
  // Daylight time: Eastern is UTC-4 in July.
  assert.equal(
    fromZonedInput("2026-07-04T21:00", "America/New_York").toISOString(),
    "2026-07-05T01:00:00.000Z",
  );
  assert.equal(
    fromZonedInput("2026-12-19T20:30", "America/Los_Angeles").toISOString(),
    "2026-12-20T04:30:00.000Z",
  );
});

test("fromZonedInput leaves a value with an offset as that instant", () => {
  assert.equal(
    fromZonedInput("2026-12-20T01:30:00.000Z", "America/New_York").toISOString(),
    "2026-12-20T01:30:00.000Z",
  );
});

test("toZonedInput and fromZonedInput round-trip", () => {
  const instant = new Date("2026-03-08T07:30:00Z"); // 3:30 AM EDT, just after the clocks change
  const value = toZonedInput(instant, "America/New_York");
  assert.equal(value, "2026-03-08T03:30");
  assert.equal(fromZonedInput(value, "America/New_York").toISOString(), instant.toISOString());
  assert.equal(toZonedInput(null, "America/New_York"), "");
});

test("withoutLongPastEvents keeps every event the browser could still show", () => {
  // Server runs in UTC with no organization zone; viewers can be anywhere.
  const noEnd = { startAt: new Date("2026-12-16T15:00:00Z"), endAt: null }; // 10 AM Dec 16 in NY
  const ended = { startAt: new Date("2026-12-16T14:00:00Z"), endAt: new Date("2026-12-16T15:00:00Z") };
  // 11:30 PM Dec 16 in New York: the browser still shows noEnd, so the server keeps it.
  const lateNY = new Date("2026-12-17T04:30:00Z");
  assert.equal(isUpcoming(noEnd, lateNY, NY), true);
  assert.deepEqual(withoutLongPastEvents([noEnd, ended], undefined, lateNY), [noEnd, ended]);
  // Two days later both are dropped.
  assert.deepEqual(withoutLongPastEvents([noEnd, ended], undefined, new Date("2026-12-19T00:00:00Z")), []);
});

test("weekly repeats in the organization's zone keep their local time across daylight saving", () => {
  const first = fromZonedInput("2026-10-30T20:30", "America/New_York"); // EDT
  const next = addWeeks(first, 1, inZone("America/New_York")); // after clocks go back
  assert.equal(formatInZone(next, "MMM d h:mm a", "America/New_York"), "Nov 6 8:30 PM");
});

// An event with a date but no set time, Sat Jan 10, 2027 in New York: midnight local is 05:00 UTC.
const dateOnlyJan10 = { startAt: fromZonedInput("2027-01-10", NY), endAt: null, dateOnly: true };

test("fromZonedInput reads a date-only value as midnight in the zone", () => {
  assert.equal(dateOnlyJan10.startAt.toISOString(), "2027-01-10T05:00:00.000Z");
  assert.equal(toZonedDateInput(dateOnlyJan10.startAt, NY), "2027-01-10");
});

test("withoutTime strips the time from display patterns", () => {
  assert.equal(withoutTime("MMM d · h:mm a"), "MMM d");
  assert.equal(withoutTime("MMM d, h:mm a"), "MMM d");
  assert.equal(withoutTime("EEEE, MMMM d · h:mm a"), "EEEE, MMMM d");
  assert.equal(withoutTime("h:mm a"), "");
  assert.equal(withoutTime("EEEE, MMMM d, yyyy"), "EEEE, MMMM d, yyyy");
});

test("an event with no set time shows only its date", () => {
  assert.equal(formatEventStart(dateOnlyJan10, "MMM d · h:mm a", NY), "Jan 10");
  assert.equal(eventTimeRange(dateOnlyJan10, NY), "");
  assert.equal(eventTimeRange(lantern, NY), "6:00 PM – 8:00 PM");
  assert.equal(formatEventStart(lantern, "MMM d · h:mm a", NY), "Dec 17 · 6:00 PM");
});

test("a time-only pattern on an event with no set time is empty, not a crash", () => {
  // The admin queue and public calendar ask for just the time ("h:mm a")
  // alongside the date, shown separately. For a date-only event that strips
  // to an empty pattern, which must not be handed to the date library.
  assert.equal(formatEventStart(dateOnlyJan10, "h:mm a", NY), "");
});

test("an event with no set time stays upcoming through the end of its day", () => {
  assert.equal(isUpcoming(dateOnlyJan10, new Date("2027-01-11T04:30:00Z"), NY), true); // 11:30 PM Jan 10 NY
  assert.equal(isUpcoming(dateOnlyJan10, new Date("2027-01-11T05:30:00Z"), NY), false);
});

test("calendar exports use the local day with an exclusive next-day end", () => {
  assert.equal(icalDate(dateOnlyJan10.startAt, NY), "20270110");
  assert.equal(icalDateOnlyEnd(dateOnlyJan10, NY), "20270111");
});

// Google Calendar all-day events arrive as noon UTC with an exclusive DTEND.
const noonUtc = (d: string) => new Date(`${d}T12:00:00Z`);

test("a one-day all-day feed event has no end", () => {
  assert.equal(feedDateOnlyLastDay(noonUtc("2027-06-10"), noonUtc("2027-06-11")), null);
  assert.equal(feedDateOnlyLastDay(noonUtc("2027-06-10"), null), null);
});

test("a multi-day all-day feed event keeps its last day and stays upcoming through it", () => {
  const start = noonUtc("2027-06-10");
  const fair = { startAt: start, endAt: feedDateOnlyLastDay(start, noonUtc("2027-06-13")), dateOnly: true };
  assert.equal(fair.endAt?.toISOString(), "2027-06-12T12:00:00.000Z");
  assert.equal(isUpcoming(fair, new Date("2027-06-11T18:00:00Z"), NY), true);
  assert.equal(isUpcoming(fair, new Date("2027-06-12T23:00:00Z"), NY), true);
  assert.equal(isUpcoming(fair, new Date("2027-06-13T05:00:00Z"), NY), false);
  assert.equal(eventTimeRange(fair, NY), "Through Jun 12");
  assert.equal(icalDateOnlyEnd(fair, NY), "20270613");
});
