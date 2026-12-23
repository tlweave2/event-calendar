import { test } from "node:test";
import assert from "node:assert/strict";
import { compareToKey, type KeyEntry } from "./flyer-key";

const key: KeyEntry = {
  eventId: "e1",
  fields: {
    title: "Cinco de Mayo Car Show",
    startAt: "2026-05-02T17:00",
    endAt: "2026-05-02T20:00",
    cost: "",
    locationName: "Downtown Manteca",
    address: "",
  },
  skip: [],
};

test("compareToKey sorts reads into right, blank, wrong and made up", () => {
  const read = { title: "CINCO DE MAYO CAR SHOW 2026", startAt: "2026-05-02T05:00", endAt: "", cost: "Free", locationName: "Downtown Manteca", address: "" };
  assert.equal(compareToKey(read, key, "title"), "right");
  assert.equal(compareToKey(read, key, "date"), "right");
  assert.equal(compareToKey(read, key, "start time"), "wrong"); // AM/PM flip
  assert.equal(compareToKey(read, key, "end time"), "blank");
  assert.equal(compareToKey(read, key, "cost"), "made_up"); // flyer shows no price
  assert.equal(compareToKey(read, key, "address"), "right"); // blank and not on the flyer
});
