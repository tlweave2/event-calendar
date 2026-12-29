import { test } from "node:test";
import assert from "node:assert/strict";
import { canInvite } from "./invite-rules";

test("owners can invite any role", () => {
  for (const role of ["OWNER", "ADMIN", "EDITOR"]) assert.ok(canInvite("OWNER", role, "OWNER"));
});

test("admins can invite admins and editors only", () => {
  assert.ok(canInvite("ADMIN", "ADMIN"));
  assert.ok(canInvite("ADMIN", "EDITOR", "ADMIN"));
  assert.ok(!canInvite("ADMIN", "OWNER"));
  assert.ok(!canInvite("ADMIN", "EDITOR", "OWNER"));
});

test("editors and unknown users can't invite", () => {
  assert.ok(!canInvite("EDITOR", "EDITOR"));
  assert.ok(!canInvite(undefined, "EDITOR"));
});
