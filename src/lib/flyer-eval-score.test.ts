import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, scoreFlyer, type Truth } from "./flyer-eval-score";

const truth: Truth = {
  startLocal: "2027-01-10T19:00",
  endLocal: "",
  title: "Winter Swing Dance",
  locationName: "Clarkston Community Center",
  address: "",
  cost: "Free",
};

test("scores each field against the published event", () => {
  const s = scoreFlyer(
    {
      startAt: "2027-01-10T19:00",
      endAt: "",
      title: "WINTER SWING  DANCE!",
      locationName: "Clarkston Community Center",
      address: "1 Main St",
      cost: "free",
    },
    truth,
  );
  assert.equal(s.date, true);
  assert.equal(s["start time"], true);
  assert.equal(s["end time"], true);
  assert.equal(s.title, true); // case, spacing and punctuation ignored
  assert.equal(s.cost, true);
  assert.equal(s.address, false); // AI filled an address the event doesn't have
});

test("right date with the wrong time scores the date only", () => {
  const s = scoreFlyer({ startAt: "2027-01-10T04:00" }, truth);
  assert.equal(s.date, true);
  assert.equal(s["start time"], false);
});

test("date-only events match a date-only answer", () => {
  const s = scoreFlyer({ startAt: "2027-01-10" }, { ...truth, startLocal: "2027-01-10" });
  assert.equal(s["start time"], true);
});

test("parses quoted CSV fields with commas, quotes and newlines", () => {
  const rows = parseCsv('a,b,c\r\n1,"x, y","say ""hi""\nthere"\n2,,z\n');
  assert.deepEqual(rows, [
    { a: "1", b: "x, y", c: 'say "hi"\nthere' },
    { a: "2", b: "", c: "z" },
  ]);
});
