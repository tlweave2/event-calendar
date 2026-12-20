import { test } from "node:test";
import assert from "node:assert/strict";
import {
  dayKey,
  dayLabel,
  formatInZone,
  isUpcoming,
  pickTimeZone,
  validTimeZone,
  withoutLongPastEvents,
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

test("pickTimeZone: a deliberately chosen zone wins over the feed", () => {
  assert.equal(pickTimeZone("America/Chicago", "America/New_York"), "America/Chicago");
});

test("pickTimeZone: an untouched default gives way to the feed's zone", () => {
  assert.equal(pickTimeZone("America/Los_Angeles", "America/New_York"), "America/New_York");
  assert.equal(pickTimeZone("America/New_York", "America/Denver"), "America/Denver");
});

test("pickTimeZone: a chosen zone is used even without a feed", () => {
  assert.equal(pickTimeZone("Pacific/Auckland", null), "Pacific/Auckland");
});

test("pickTimeZone: a default setting with no usable feed zone is still used, never the server's UTC", () => {
  assert.equal(pickTimeZone("America/New_York", null), "America/New_York");
  assert.equal(pickTimeZone("America/Los_Angeles", null), "America/Los_Angeles");
  assert.equal(pickTimeZone("America/New_York", "Not/AZone"), "America/New_York");
});

test("formatInZone: a New York tenant's evening event reads the same day on the server (UTC)", () => {
  // 8:30 PM EST on Dec 19 is 01:30 UTC on Dec 20.
  const start = new Date("2026-12-20T01:30:00Z");
  const zone = pickTimeZone("America/New_York", null);
  assert.equal(formatInZone(start, "MMMM d h:mm a", zone), "December 19 8:30 PM");
});

test("pickTimeZone: an invalid setting uses the feed zone, else viewer-local time", () => {
  assert.equal(pickTimeZone("Bogus/Zone", "America/New_York"), "America/New_York");
  assert.equal(pickTimeZone("Bogus/Zone", null), undefined);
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
