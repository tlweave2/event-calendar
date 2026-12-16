import { test } from "node:test";
import assert from "node:assert/strict";
import { isUpcoming, localDayKey } from "./upcoming";

// The test script runs with TZ=UTC, so local time here is UTC.
const now = new Date("2026-12-16T15:00:00Z");

test("an event that has ended is not upcoming", () => {
  assert.equal(
    isUpcoming({ startAt: new Date("2026-12-15T23:00:00Z"), endAt: new Date("2026-12-16T01:00:00Z") }, now),
    false,
  );
});

test("an event in progress stays upcoming until it ends", () => {
  assert.equal(
    isUpcoming({ startAt: new Date("2026-12-16T14:00:00Z"), endAt: new Date("2026-12-16T16:00:00Z") }, now),
    true,
  );
});

test("a future event is upcoming", () => {
  assert.equal(
    isUpcoming({ startAt: new Date("2026-12-17T23:00:00Z"), endAt: new Date("2026-12-18T01:00:00Z") }, now),
    true,
  );
});

test("an event without an end time stays listed for the rest of its start day", () => {
  assert.equal(isUpcoming({ startAt: new Date("2026-12-16T09:00:00Z"), endAt: null }, now), true);
  assert.equal(isUpcoming({ startAt: new Date("2026-12-15T09:00:00Z"), endAt: null }, now), false);
});

test("accepts serialized dates", () => {
  assert.equal(isUpcoming({ startAt: "2026-12-17T23:00:00.000Z", endAt: "2026-12-18T01:00:00.000Z" }, now), true);
});

test("localDayKey uses the local calendar day", () => {
  assert.equal(localDayKey(new Date("2026-12-17T23:00:00Z")), "2026-12-17");
  assert.equal(localDayKey("2026-12-17T00:30:00.000Z"), "2026-12-17");
});
