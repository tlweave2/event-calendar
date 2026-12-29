import { before, test } from "node:test";
import assert from "node:assert/strict";

// spam-guard imports the Prisma client, which needs a connection string at
// import time (it doesn't connect until queried).
process.env.DATABASE_URL ??= "postgresql://test:test@localhost:5432/test";
let checkFormToken: typeof import("./spam-guard").checkFormToken;
let createFormToken: typeof import("./spam-guard").createFormToken;
let hashKey: typeof import("./spam-guard").hashKey;
let canonicalEmail: typeof import("./spam-guard").canonicalEmail;
before(async () => {
  ({ canonicalEmail, checkFormToken, createFormToken, hashKey } = await import("./spam-guard"));
});

const t0 = 1_800_000_000_000;

test("form token is accepted after a few seconds", () => {
  const token = createFormToken("tenant-a", t0);
  assert.equal(checkFormToken(token, "tenant-a", t0 + 10_000), "ok");
});

test("form token submitted too quickly is flagged", () => {
  const token = createFormToken("tenant-a", t0);
  assert.equal(checkFormToken(token, "tenant-a", t0 + 1_000), "too_fast");
});

test("form token expires after a day", () => {
  const token = createFormToken("tenant-a", t0);
  assert.equal(checkFormToken(token, "tenant-a", t0 + 25 * 60 * 60 * 1000), "expired");
});

test("form token can't be reused for another calendar or tampered with", () => {
  const token = createFormToken("tenant-a", t0);
  const [, sig] = token.split(".");
  assert.equal(checkFormToken(token, "tenant-b", t0 + 10_000), "invalid");
  assert.equal(checkFormToken(`${t0 - 60_000}.${sig}`, "tenant-a", t0 + 10_000), "invalid");
  assert.equal(checkFormToken("garbage", "tenant-a", t0), "invalid");
  assert.equal(checkFormToken(undefined, "tenant-a", t0), "invalid");
});

test("hashKey is stable, case-insensitive and doesn't contain the input", () => {
  assert.equal(hashKey("Someone@Example.com "), hashKey("someone@example.com"));
  assert.notEqual(hashKey("a@example.com"), hashKey("b@example.com"));
  assert.ok(!hashKey("someone@example.com").includes("someone"));
  assert.equal(hashKey("x").length, 64);
});

test("canonicalEmail folds Gmail dot and plus variants together", () => {
  assert.equal(canonicalEmail("J.a.ne+x@GoogleMail.com"), "jane@gmail.com");
  assert.equal(canonicalEmail("jane.doe+x@example.com"), "jane.doe@example.com");
});

test("requests arriving together can't exceed a rate limit", async () => {
  const { consumeRateLimits } = await import("./spam-guard");
  const { prisma } = await import("./prisma");
  type Row = { id: string; kind: string; key: string };
  let rows: Row[] = [];
  const tick = () => new Promise((resolve) => setImmediate(resolve));
  Object.defineProperty(prisma, "rateLimitHit", {
    configurable: true,
    value: {
      createMany: async ({ data }: { data: Row[] }) => { await tick(); rows.push(...data); },
      count: async ({ where }: { where: Row }) => {
        await tick();
        return rows.filter((r) => r.kind === where.kind && r.key === where.key).length;
      },
      deleteMany: async ({ where }: { where: { id?: { in: string[] } } }) => {
        rows = rows.filter((r) => !where.id?.in.includes(r.id));
      },
    },
  });
  const rule = { kind: "t", limit: 3, windowMs: 60_000 };
  const burst = await Promise.all(
    Array.from({ length: 10 }, () => consumeRateLimits([{ rule, value: "a" }])),
  );
  assert.ok(burst.filter(Boolean).length <= 3);
  assert.equal(rows.length, burst.filter(Boolean).length);

  rows = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(await consumeRateLimits([{ rule, value: "a" }]), i < 3);
  }
  assert.equal(rows.length, 3);
});
