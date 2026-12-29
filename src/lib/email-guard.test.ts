import { test } from "node:test";
import assert from "node:assert/strict";

process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";

test("demo calendars never send email", async () => {
  const { mayEmail } = await import("./email-guard");
  // Returns before touching the database.
  assert.equal(await mayEmail({ isDemoSandbox: true }, "stranger@example.com"), false);
});
