/**
 * Read-only report of the time zone each tenant's events are shown and
 * entered in. Changes nothing.
 *
 *   DATABASE_URL=... npm run audit:timezones
 *
 * The saved setting is used whenever it is a valid zone. Rows marked
 * "differs from Google Calendar" have a feed in another zone, which may mean
 * the setting is wrong; rows marked "no valid zone" fall back to the feed's
 * zone or the server's.
 */
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { parseCalendarTimeZone } from "../src/lib/ics-parser";
import { pickTimeZone, validTimeZone } from "../src/lib/event-time";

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
    const used = picked ?? "(server's local time)";
    let status: string;
    if (!validTimeZone(t.timezone)) {
      status = picked ? "no valid zone: using Google Calendar zone" : "no valid zone";
    } else if (feedZone && validTimeZone(feedZone) && feedZone !== t.timezone) {
      status = "differs from Google Calendar: check it";
    } else {
      status = "ok";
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
  const flagged = rows.filter((r) => r.status !== "ok").length;
  console.log(`${rows.length} tenants, ${flagged} to check.`);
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
