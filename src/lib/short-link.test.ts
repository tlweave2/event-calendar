import { test } from "node:test";
import assert from "node:assert/strict";
import { shortCalendarUrl } from "./short-link";

test("builds short calendar and submit links", () => {
  assert.equal(shortCalendarUrl("https://www.useventful.com", "clarkston"), "https://www.useventful.com/c/clarkston");
  assert.equal(shortCalendarUrl("https://www.useventful.com/", "clarkston", "submit"), "https://www.useventful.com/c/clarkston/submit");
});
