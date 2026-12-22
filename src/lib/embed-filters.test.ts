import { test } from "node:test";
import assert from "node:assert/strict";
import { groupByDay, inDateRange, rangeWindow } from "./embed-filters";

const zone = "America/Detroit";
// Tuesday, Dec 22, 2026, 10:00 AM in Detroit (15:00 UTC).
const now = new Date("2026-12-22T15:00:00Z");

test("today covers only the organization's current day", () => {
  assert.equal(inDateRange({ startAt: "2026-12-22T23:00:00Z", endAt: null }, "today", now, zone), true);
  // Dec 23, 1 AM Detroit is tomorrow there, though still Dec 22 in some zones.
  assert.equal(inDateRange({ startAt: "2026-12-23T06:00:00Z", endAt: null }, "today", now, zone), false);
});

test("an event that started yesterday and runs today counts as today", () => {
  const ongoing = { startAt: "2026-12-21T05:00:00Z", endAt: "2026-12-24T05:00:00Z", dateOnly: true };
  assert.equal(inDateRange(ongoing, "today", now, zone), true);
});

test("this weekend on a weekday is the coming Saturday and Sunday", () => {
  const win = rangeWindow("weekend", now, zone)!;
  assert.equal(win.start.toISOString(), "2026-12-26T05:00:00.000Z");
  assert.equal(win.end.toISOString(), "2026-12-28T04:59:59.999Z");
  assert.equal(inDateRange({ startAt: "2026-12-25T23:00:00Z", endAt: null }, "weekend", now, zone), false);
  assert.equal(inDateRange({ startAt: "2026-12-27T18:00:00Z", endAt: null }, "weekend", now, zone), true);
});

test("this weekend on a Sunday is just that day", () => {
  const sunday = new Date("2026-12-27T15:00:00Z");
  const win = rangeWindow("weekend", sunday, zone)!;
  assert.equal(win.start.toISOString(), "2026-12-27T05:00:00.000Z");
  assert.equal(win.end.toISOString(), "2026-12-28T04:59:59.999Z");
});

test("next 7 days and this month", () => {
  assert.equal(inDateRange({ startAt: "2026-12-28T18:00:00Z", endAt: null }, "week", now, zone), true);
  assert.equal(inDateRange({ startAt: "2026-12-29T18:00:00Z", endAt: null }, "week", now, zone), false);
  assert.equal(inDateRange({ startAt: "2026-12-31T18:00:00Z", endAt: null }, "month", now, zone), true);
  assert.equal(inDateRange({ startAt: "2027-01-01T18:00:00Z", endAt: null }, "month", now, zone), false);
});

test("groupByDay puts ongoing events under today and sorts by day", () => {
  const groups = groupByDay(
    [
      { id: "b", startAt: "2026-12-24T01:00:00Z", endAt: null },
      { id: "a", startAt: "2026-12-20T05:00:00Z", endAt: "2026-12-26T05:00:00Z", dateOnly: true },
      { id: "c", startAt: "2026-12-22T20:00:00Z", endAt: null },
    ],
    now,
    zone,
  );
  assert.deepEqual(
    groups.map((g) => [g.key, g.events.map((e) => e.id)]),
    [
      ["2026-12-22", ["a", "c"]],
      ["2026-12-23", ["b"]],
    ],
  );
});

import { accentFor, textOn } from "./embed-styles";

test("text color stays readable on light and dark brand colors", () => {
  assert.equal(textOn("#facc15"), "#111827");
  assert.equal(textOn("#111111"), "#ffffff");
  assert.equal(textOn("#2563eb"), "#ffffff");
  assert.equal(accentFor("#111111", true), "#e5e7eb");
  assert.equal(accentFor("#111111", false), "#111111");
  assert.equal(accentFor("#2563eb", true), "#2563eb");
});

import { withAlpha } from "./embed-styles";

test("withAlpha builds soft tints", () => {
  assert.equal(withAlpha("#facc15", 0.5), "#facc1580");
  assert.equal(withAlpha("#abc", 1), "#aabbccff");
  assert.equal(withAlpha("nope", 0), "#9ca3af00");
});
