/**
 * Read-only report of events whose stored time was likely shifted by the old
 * edit bug. Changes nothing.
 *
 *   DATABASE_URL=... npx tsx scripts/audit-event-times.ts [tenant-slug] [--all]
 *
 * Before the fix, saving an event in the admin sent its time as a bare
 * "2026-12-19T09:00", which the server (UTC) read as UTC. Each save moved the
 * event by the editor's UTC offset: 5 hours earlier for Eastern in winter,
 * compounding on every save. Flyer imports were read the same way once.
 *
 * For each upcoming event (all events with --all) it prints the time as shown
 * in the tenant's zone, how many times it was edited (from the audit log),
 * and what the time would be with one or more shifts undone, plus any time
 * mentioned in the description to compare against.
 */
import { PrismaClient } from "../generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { formatInZone, validTimeZone } from "../src/lib/event-time";
import { tz } from "@date-fns/tz";

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error("DATABASE_URL is not set");
  process.exit(1);
}

const args = process.argv.slice(2);
const slug = args.find((a) => !a.startsWith("--"));
const includePast = args.includes("--all");

const pool = new Pool({ connectionString });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

/** The zone's UTC offset in hours at a given instant, e.g. -5 for EST. */
function offsetHours(date: Date, zone: string): number {
  return -tz(zone)(date).getTimezoneOffset() / 60;
}

/** The instant with n edit-shifts undone: each shift moved it by the offset. */
function undoShifts(date: Date, zone: string, n: number): Date {
  let d = date;
  for (let i = 0; i < n; i++) d = new Date(d.getTime() - offsetHours(d, zone) * 3_600_000);
  return d;
}

const TIME_IN_TEXT = /\b\d{1,2}(:\d{2})?\s*(a\.?m\.?|p\.?m\.?|noon|midnight)/gi;

async function main() {
  const tenants = await prisma.tenant.findMany({
    where: slug ? { slug } : undefined,
    select: { id: true, slug: true, timezone: true },
    orderBy: { slug: "asc" },
  });
  if (tenants.length === 0) {
    console.error(slug ? `No tenant with slug "${slug}"` : "No tenants");
    process.exitCode = 1;
    return;
  }

  for (const t of tenants) {
    const zone = validTimeZone(t.timezone) ?? "UTC";
    const events = await prisma.event.findMany({
      where: {
        tenantId: t.id,
        ...(includePast ? {} : { startAt: { gte: new Date(Date.now() - 86_400_000) } }),
      },
      select: {
        id: true,
        title: true,
        description: true,
        startAt: true,
        endAt: true,
        createdAt: true,
        updatedAt: true,
        seriesId: true,
      },
      orderBy: { startAt: "asc" },
    });
    if (events.length === 0) continue;

    const edits = await prisma.auditLog.groupBy({
      by: ["eventId"],
      where: { tenantId: t.id, action: "event.edited", eventId: { in: events.map((e) => e.id) } },
      _count: { _all: true },
    });
    const editCount = new Map(edits.map((e) => [e.eventId, e._count._all]));

    const fmt = (d: Date | null) => (d ? formatInZone(d, "EEE MMM d yyyy h:mm a", zone) : "");
    const rows = events.map((e) => {
      const n = editCount.get(e.id) ?? 0;
      const localHour = Number(formatInZone(e.startAt, "H", zone));
      const mentioned = [...new Set((e.description ?? "").match(TIME_IN_TEXT) ?? [])].slice(0, 3);
      return {
        id: e.id,
        title: e.title.slice(0, 50),
        shown: fmt(e.startAt),
        end: e.endAt ? formatInZone(e.endAt, "h:mm a", zone) : "",
        edits: n,
        ifOneShiftUndone: fmt(undoShifts(e.startAt, zone, 1)),
        ifAllShiftsUndone: n > 1 ? fmt(undoShifts(e.startAt, zone, n)) : "",
        description: mentioned.join("; "),
        // An early-morning time on an edited event is the bug's fingerprint.
        flag: n > 0 && localHour >= 1 && localHour < 7 ? "LIKELY SHIFTED" : n > 0 ? "edited" : "",
        created: e.createdAt.toISOString().slice(0, 10),
        updated: e.updatedAt.toISOString().slice(0, 10),
      };
    });

    console.log(`\n=== ${t.slug} (${zone}) — ${rows.length} events`);
    console.table(rows.filter((r) => r.flag));
    const likely = rows.filter((r) => r.flag === "LIKELY SHIFTED").length;
    const edited = rows.filter((r) => r.edits > 0).length;
    const early = rows.filter((r) => {
      const h = Number(r.shown.match(/(\d+):\d+ (AM|PM)$/)?.[1]);
      return r.shown.endsWith("AM") && h >= 1 && h < 7 && r.edits === 0;
    });
    console.log(`${edited} edited, ${likely} likely shifted.`);
    if (early.length) {
      console.log(`${early.length} early-morning events never edited (check: flyer import or entered that way):`);
      console.table(early.map(({ id, title, shown, description, created }) => ({ id, title, shown, description, created })));
    }
  }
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
