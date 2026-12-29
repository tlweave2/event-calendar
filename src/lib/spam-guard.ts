import crypto from "crypto";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import { FLYER_SCANS_PER_MONTH } from "@/lib/plans";

// Anti-abuse helpers for the public, unauthenticated endpoints (event
// submission, image upload, flyer scanning). Everything is stored in our own
// database; no third-party CAPTCHA service is involved.

/** Real people take longer than this to fill in the submission form. */
const MIN_FORM_MS = 3_000;
/** Tokens older than this are rejected; the visitor just reloads the page. */
const MAX_FORM_MS = 24 * 60 * 60 * 1000;

export const HONEYPOT_FIELD = "website";

function secret(): string {
  return process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET ?? "dev-only-spam-guard-secret";
}

function hmac(value: string): string {
  return crypto.createHmac("sha256", secret()).update(value).digest("hex");
}

/**
 * Issued when the submission form is rendered. Proves the form came from our
 * page and records when, so we can reject submissions sent too quickly.
 */
export function createFormToken(tenantId: string, now = Date.now()): string {
  return `${now}.${hmac(`form:${tenantId}:${now}`)}`;
}

export type FormTokenCheck = "ok" | "invalid" | "expired" | "too_fast";

export function checkFormToken(
  token: string | undefined,
  tenantId: string,
  now = Date.now(),
): FormTokenCheck {
  if (!token) return "invalid";
  const [ts, sig] = token.split(".");
  const issuedAt = Number(ts);
  if (!Number.isFinite(issuedAt) || !sig) return "invalid";

  const expected = hmac(`form:${tenantId}:${issuedAt}`);
  const a = Buffer.from(sig, "hex");
  const b = Buffer.from(expected, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return "invalid";

  const age = now - issuedAt;
  if (age < MIN_FORM_MS) return "too_fast";
  if (age > MAX_FORM_MS) return "expired";
  return "ok";
}

/**
 * One mailbox, one rate-limit key: Gmail ignores dots and "+tags", which bots
 * use to make a single address look like many.
 */
export function canonicalEmail(email: string): string {
  const [local = "", domain = ""] = email.trim().toLowerCase().split("@");
  const base = local.split("+")[0];
  return domain === "gmail.com" || domain === "googlemail.com"
    ? `${base.replaceAll(".", "")}@gmail.com`
    : `${base}@${domain}`;
}

/** Salted hash so raw IPs and emails are never stored. */
export function hashKey(value: string): string {
  return hmac(`key:${value.trim().toLowerCase()}`).slice(0, 64);
}

/** Client IP as reported by the hosting proxy (Vercel sets x-forwarded-for). */
export async function getClientIp(): Promise<string> {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || h.get("x-real-ip") || "unknown";
}

export type RateLimitRule = { kind: string; limit: number; windowMs: number };

export const LIMITS = {
  submitPerIp: { kind: "submit:ip", limit: 5, windowMs: 60 * 60 * 1000 },
  submitPerEmail: { kind: "submit:email", limit: 10, windowMs: 24 * 60 * 60 * 1000 },
  uploadPerIp: { kind: "upload:ip", limit: 20, windowMs: 60 * 60 * 1000 },
  flyerScanPerIp: { kind: "flyer:ip", limit: 20, windowMs: 60 * 60 * 1000 },
  signupPerIp: { kind: "signup:ip", limit: 3, windowMs: 60 * 60 * 1000 },
  signupPerEmail: { kind: "signup:email", limit: 2, windowMs: 24 * 60 * 60 * 1000 },
  resetPerIp: { kind: "reset:ip", limit: 5, windowMs: 60 * 60 * 1000 },
  resetPerEmail: { kind: "reset:email", limit: 5, windowMs: 24 * 60 * 60 * 1000 },
  // Emails to an address nobody has proven they own, across all calendars.
  confirmPerEmail: { kind: "confirm:email", limit: 3, windowMs: 24 * 60 * 60 * 1000 },
  noticePerEmail: { kind: "notice:email", limit: 10, windowMs: 24 * 60 * 60 * 1000 },
  inviteePerEmail: { kind: "invite:email", limit: 3, windowMs: 24 * 60 * 60 * 1000 },
  invitesPerTenant: { kind: "invite:tenant", limit: 20, windowMs: 24 * 60 * 60 * 1000 },
  demoPerIp: { kind: "demo:ip", limit: 10, windowMs: 60 * 60 * 1000 },
  // Per calendar, counting admin and public scans alike (each costs an API call).
  flyerScansPerTenant: { kind: "flyer:tenant", limit: FLYER_SCANS_PER_MONTH, windowMs: 30 * 24 * 60 * 60 * 1000 },
} satisfies Record<string, RateLimitRule>;

/** Rows are kept as long as the longest window needs them. */
const RETENTION_MS = Math.max(...Object.values(LIMITS).map((rule) => rule.windowMs));

/**
 * Records a hit against every rule, then counts. Recording first means requests
 * arriving at the same instant see each other and can't all slip under a limit.
 * A blocked request's hits are removed again, so it doesn't use up the
 * allowance. Returns false when any rule is over its limit.
 */
export async function consumeRateLimits(
  checks: { rule: RateLimitRule; value: string }[],
): Promise<boolean> {
  const now = Date.now();
  const hits = checks.map(({ rule, value }) => ({
    rule,
    row: { id: crypto.randomUUID(), kind: rule.kind, key: hashKey(value) },
  }));

  await prisma.rateLimitHit.createMany({ data: hits.map((hit) => hit.row) });

  const counts = await Promise.all(
    hits.map(({ rule, row }) =>
      prisma.rateLimitHit.count({
        where: { kind: row.kind, key: row.key, createdAt: { gte: new Date(now - rule.windowMs) } },
      }),
    ),
  );
  if (counts.some((count, i) => count > hits[i].rule.limit)) {
    await prisma.rateLimitHit.deleteMany({ where: { id: { in: hits.map((hit) => hit.row.id) } } });
    return false;
  }

  // Keep the table small without needing a cron job.
  if (Math.random() < 0.02) {
    prisma.rateLimitHit
      .deleteMany({ where: { createdAt: { lt: new Date(now - RETENTION_MS) } } })
      .catch((err) => console.error("[spam-guard] prune failed:", err));
  }

  return true;
}
