import { test } from "node:test";
import assert from "node:assert/strict";
import { isOwnerEmail } from "./owner";

test("matches listed owners, ignoring case and spaces", () => {
  assert.equal(isOwnerEmail("Owner@Example.com", "a@b.com, owner@example.com"), true);
});

test("rejects everyone when no owners are set", () => {
  assert.equal(isOwnerEmail("owner@example.com", undefined), false);
  assert.equal(isOwnerEmail("owner@example.com", ""), false);
  assert.equal(isOwnerEmail("", " , "), false);
});

test("rejects emails that aren't listed", () => {
  assert.equal(isOwnerEmail("someone@example.com", "owner@example.com"), false);
  assert.equal(isOwnerEmail(null, "owner@example.com"), false);
});
