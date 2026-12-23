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

test("checkStart separates time-zone artifacts from real misses", async () => {
  const { checkStart } = await import("./flyer-eval-score");
  const t: Truth = { ...truth, startLocal: "2027-01-10T14:00" };
  assert.equal(checkStart("2027-01-10T14:00", t, -300), "match");
  // Stored as if 7 PM were UTC, then shown in Eastern time: 5 hours earlier.
  assert.equal(checkStart("2027-01-10T19:00", t, -300), "tz_shift");
  // Two bad admin saves: 10 hours.
  assert.equal(checkStart("2027-01-11T00:00", t, -300), "tz_shift");
  assert.equal(checkStart("2027-01-10T15:00", t, -300), "miss");
  const midnight: Truth = { ...truth, startLocal: "2027-01-10T00:00", endLocal: "" };
  assert.equal(checkStart("2027-01-10T18:00", midnight, -300), "no_time_published");
  const dateOnly: Truth = { ...truth, startLocal: "2027-01-10" };
  assert.equal(checkStart("2027-01-10T18:00", dateOnly, -300), "date_only");
  assert.equal(checkStart("2027-01-11", dateOnly, -300), "miss");
});

test("countedFields only asks for what the flyer shows", async () => {
  const { countedFields, isJunkTitle } = await import("./flyer-eval-score");
  const label = { isFlyer: true, showsDate: true, showsTime: true, recurring: false, multipleDates: false };
  assert.deepEqual(countedFields({ label, inSeries: false, junk: false }, "match").sort(), [
    "address", "cost", "date", "end time", "start time", "title", "venue",
  ]);
  assert.deepEqual(countedFields({ label: { ...label, isFlyer: false }, inSeries: false, junk: false }, "match"), []);
  assert.ok(!countedFields({ label: { ...label, recurring: true }, inSeries: false, junk: false }, "match").includes("date"));
  assert.ok(!countedFields({ label: { ...label, showsTime: false }, inSeries: false, junk: false }, "miss").includes("start time"));
  assert.ok(!countedFields({ label, inSeries: false, junk: false }, "tz_shift").includes("start time"));
  assert.ok(!countedFields({ inSeries: true, junk: false }, "match").includes("date"));
  assert.ok(isJunkTitle("gggg") && isJunkTitle("test event") && !isJunkTitle("Black Friday"));
});

test("scoreClose allows extra words and free-vs-blank cost", async () => {
  const { scoreClose } = await import("./flyer-eval-score");
  const s = scoreClose(
    { title: "Cinco de Mayo Car Show", locationName: "Downtown Manteca", address: "", cost: "Free" },
    { ...truth, title: "Cinco De Mayo Car Show 2026", locationName: "Downtown Manteca, CA", address: "", cost: "" },
  );
  assert.deepEqual(s, { cost: true, title: true, venue: true, address: true });
  const t = scoreClose({ title: "Winter Concert", cost: "$25" }, { ...truth, title: "Spring Gala", cost: "$20" });
  assert.equal(t.title, false);
  assert.equal(t.cost, false);
});

test("close match ignores abbreviations, years and ordinals", async () => {
  const { scoreClose } = await import("./flyer-eval-score");
  const s = scoreClose(
    { title: "US Biotech Day", locationName: "UW Bothell", address: "7305 Navigation Blvd.", cost: "" },
    { ...truth, title: "The 3rd U.S Biotech Day 2026", locationName: "Bothell", address: "7305 NAVIGATION Boulevard", cost: "" },
  );
  assert.deepEqual(s, { cost: true, title: true, venue: true, address: true });
});

test("labels can say a field isn't on the flyer", async () => {
  const { countedFields } = await import("./flyer-eval-score");
  const label = {
    isFlyer: true, showsDate: true, showsTime: true, recurring: false, multipleDates: false,
    showsEndTime: false, showsCost: false, showsVenue: true, showsAddress: false,
  };
  assert.deepEqual(countedFields({ label, inSeries: false, junk: false }, "match").sort(), [
    "date", "start time", "title", "venue",
  ]);
});

test("close match handles hyphens, acronyms, plurals and street addresses", async () => {
  const { scoreClose } = await import("./flyer-eval-score");
  const s = scoreClose(
    { title: "Creative Coworking", locationName: "Tabla Restaurant locations", address: "1160 1st Ave", cost: "" },
    { ...truth, title: "Creative Co-working", locationName: "All Tabla Restaurant Location", address: "1160 1st Avenue, King of Prussia, PA 19406", cost: "" },
  );
  assert.equal(s.title, true);
  assert.equal(s.venue, true);
  assert.equal(scoreClose({ locationName: "HMS" }, { ...truth, locationName: "Houston Media Source" }).venue, true);
  assert.equal(scoreClose({ address: "203 Main St" }, { ...truth, address: "205 Main Street" }).address, false);
  assert.equal(scoreClose({ title: "Net Gala Ball" }, { ...truth, title: "Celebrating 40 Years of Media Access" }).title, false);
});
