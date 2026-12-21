import { test } from "node:test";
import assert from "node:assert/strict";
import { flyerDownloadHref, flyerFilename } from "./flyer-download";

test("names the file after the event", () => {
  assert.equal(flyerFilename("Winter Swing Dance!", "image/jpeg"), "winter-swing-dance-flyer.jpg");
  assert.equal(flyerFilename("Café & Crêpes", "image/png"), "cafe-crepes-flyer.png");
  assert.equal(flyerFilename("Billy Reno at One Night Stan’s", "image/jpeg"), "billy-reno-at-one-night-stans-flyer.jpg");
  assert.equal(flyerFilename("Joe's Diner", "image/jpeg"), "joes-diner-flyer.jpg");
});

test("falls back when the title has no usable characters", () => {
  assert.equal(flyerFilename("!!!", "image/webp"), "event-flyer.webp");
});

test("strips anything unsafe from the extension", () => {
  assert.equal(flyerFilename("Show", 'image/x"bad'), "show-flyer.xbad");
});

test("no download link for Google feed events", () => {
  assert.equal(flyerDownloadHref("town", "gcal_123"), null);
  assert.equal(flyerDownloadHref("town", "abc"), "/embed/town/event/abc/flyer");
});
