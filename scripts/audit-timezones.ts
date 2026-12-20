/**
 * Read-only report of which tenants' public embeds may show the wrong time
 * zone. Changes nothing.
 *
 *   DATABASE_URL=... npm run audit:timezones
 *
 * For each tenant it shows the saved setting, the time zone its Google
 * Calendar feed states (if any), and the zone the embeds will use. Tenants
 * marked "default zone" are on a default setting (America/New_York or
 * America/Los_Angeles) with no feed zone, so their embeds use that default.
 * Check those are right; tenants marked "no zone" have an invalid setting and
 * fall back to the viewer's (or server's) time.
 */
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { parseCalendarTimeZone } from "../src/lib/ics-parser";
import { UNCHOSEN_DEFAULT_TIME_ZONES, pickTimeZone, validTimeZone } from "../src/lib/event-time";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

async function feedTimeZone(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Eventful/1.0" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) return null;
    return parseCalendarTimeZone(await res.text());
  } catch {
    return null;
  }
}

async function main() {
  const tenants = await prisma.tenant.findMany({
    select: { slug: true, name: true, timezone: true, googleCalendarIcsUrl: true },
    orderBy: { slug: "asc" },
  });

  const rows = [];
  for (const t of tenants) {
    const feedZone = t.googleCalendarIcsUrl ? await feedTimeZone(t.googleCalendarIcsUrl) : null;
    const picked = pickTimeZone(t.timezone, feedZone);
    const used = picked ?? "(viewer's local time)";
    let status: string;
    if (!picked) {
      status = "no zone: invalid setting, no feed zone";
    } else if (picked === validTimeZone(t.timezone) && UNCHOSEN_DEFAULT_TIME_ZONES.includes(picked)) {
      status = "default zone: check it is right";
    } else if (picked === t.timezone && !UNCHOSEN_DEFAULT_TIME_ZONES.includes(t.timezone)) {
      status = "chosen zone";
    } else {
      status = "Google Calendar zone";
    }
    rows.push({
      slug: t.slug,
      name: t.name,
      setting: t.timezone,
      feed: t.googleCalendarIcsUrl ? (feedZone ?? "(none found)") : "-",
      used,
      status,
    });
  }

  console.table(rows);
  const defaults = rows.filter((r) => r.status.startsWith("default zone")).length;
  const none = rows.filter((r) => r.status.startsWith("no zone")).length;
  console.log(`${rows.length} tenants, ${defaults} on a default zone (check them), ${none} with no valid zone.`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
    await pool.end();
  });
