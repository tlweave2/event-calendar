import { prisma } from "@/lib/prisma";
import { addMonths, format, startOfMonth, subMonths } from "date-fns";
import { toZonedDateInput, toZonedInput, validTimeZone } from "@/lib/event-time";
import { scanCost } from "@/lib/flyer-extraction";
import { FIELDS, STRICT_FIELDS, scoreFlyer, type Field } from "@/lib/flyer-eval-score";

const DAY = 24 * 60 * 60 * 1000;

export type OwnerCalendarRow = {
  id: string;
  name: string;
  slug: string;
  createdAt: Date;
  ownerEmail: string | null;
  lastLogin: Date | null;
  events: number;
  events30: number;
  pending: number;
  views30: number;
  scans30: number;
  lastActivity: Date | null;
};

export type OwnerScanModelRow = {
  model: string;
  scans: number;
  failed: number;
  published: number;
  avgInputTokens: number;
  avgOutputTokens: number;
  avgSeconds: number;
  cost: number;
};

export type OwnerAnalytics = {
  /** When these numbers were computed (ms since epoch). */
  asOf: number;
  totals: {
    calendars: number;
    newCalendars30: number;
    activeCalendars30: number;
    events30: number;
    views30: number;
    scans30: number;
    scanCost30: number;
  };
  signupsByMonth: Array<{ label: string; count: number }>;
  scansByModel: OwnerScanModelRow[];
  /** Field accuracy of AI scans against the approved event, last 90 days. */
  accuracy: { scored: number; byField: Array<{ field: Field; strict: boolean; correct: number }> };
  calendars: OwnerCalendarRow[];
};

/** Business-wide numbers for the owner dashboard. Demo sandboxes are left out. */
export async function getOwnerAnalytics(now: Date = new Date()): Promise<OwnerAnalytics> {
  const since30 = new Date(now.getTime() - 30 * DAY);
  const since90 = new Date(now.getTime() - 90 * DAY);
  const real = { isDemoSandbox: false };
  const realTenant = { tenant: real };

  const [
    tenants,
    eventsAll,
    events30,
    pending,
    lastEvent,
    views30,
    lastView,
    scansByTenant,
    scans30,
    owners,
    logins,
    scored,
  ] = await Promise.all([
    prisma.tenant.findMany({
      where: real,
      select: { id: true, name: true, slug: true, createdAt: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.event.groupBy({ by: ["tenantId"], where: realTenant, _count: { _all: true } }),
    prisma.event.groupBy({
      by: ["tenantId"],
      where: { ...realTenant, createdAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.event.groupBy({
      by: ["tenantId"],
      where: { ...realTenant, status: "PENDING" },
      _count: { _all: true },
    }),
    prisma.event.groupBy({ by: ["tenantId"], where: realTenant, _max: { createdAt: true } }),
    prisma.pageView.groupBy({
      by: ["tenantId"],
      where: { ...realTenant, viewedAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.pageView.groupBy({ by: ["tenantId"], where: realTenant, _max: { viewedAt: true } }),
    prisma.flyerExtraction.groupBy({
      by: ["tenantId"],
      where: { ...realTenant, createdAt: { gte: since30 } },
      _count: { _all: true },
    }),
    prisma.flyerExtraction.findMany({
      where: { ...realTenant, createdAt: { gte: since30 } },
      select: {
        model: true,
        error: true,
        eventId: true,
        inputTokens: true,
        outputTokens: true,
        latencyMs: true,
      },
    }),
    prisma.user.findMany({
      where: { role: "OWNER", tenant: real },
      select: { tenantId: true, email: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.user.groupBy({ by: ["tenantId"], where: realTenant, _max: { lastLogin: true } }),
    prisma.flyerExtraction.findMany({
      where: {
        ...realTenant,
        createdAt: { gte: since90 },
        event: { is: { status: "APPROVED" } },
      },
      select: {
        fields: true,
        tenant: { select: { timezone: true } },
        event: {
          select: { startAt: true, endAt: true, dateOnly: true, title: true, locationName: true, address: true, cost: true },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 1000,
    }),
  ]);

  const count = (rows: Array<{ tenantId: string; _count: { _all: number } }>) =>
    new Map(rows.map((r) => [r.tenantId, r._count._all]));
  const eventsAllBy = count(eventsAll);
  const events30By = count(events30);
  const pendingBy = count(pending);
  const views30By = count(views30);
  const scans30By = count(scansByTenant);
  const lastEventBy = new Map(lastEvent.map((r) => [r.tenantId, r._max.createdAt]));
  const lastViewBy = new Map(lastView.map((r) => [r.tenantId, r._max.viewedAt]));
  const lastLoginBy = new Map(logins.map((r) => [r.tenantId, r._max.lastLogin]));
  const ownerBy = new Map<string, string>();
  for (const o of owners) if (!ownerBy.has(o.tenantId)) ownerBy.set(o.tenantId, o.email);

  const latest = (...dates: Array<Date | null | undefined>) =>
    dates.reduce<Date | null>((a, b) => (b && (!a || b > a) ? b : a), null);

  const calendars: OwnerCalendarRow[] = tenants.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    createdAt: t.createdAt,
    ownerEmail: ownerBy.get(t.id) ?? null,
    lastLogin: lastLoginBy.get(t.id) ?? null,
    events: eventsAllBy.get(t.id) ?? 0,
    events30: events30By.get(t.id) ?? 0,
    pending: pendingBy.get(t.id) ?? 0,
    views30: views30By.get(t.id) ?? 0,
    scans30: scans30By.get(t.id) ?? 0,
    lastActivity: latest(lastEventBy.get(t.id), lastViewBy.get(t.id), lastLoginBy.get(t.id)),
  }));

  // Busiest calendars first, then newest.
  calendars.sort(
    (a, b) => b.events30 + b.views30 - (a.events30 + a.views30) || b.createdAt.getTime() - a.createdAt.getTime(),
  );

  const signupsByMonth = Array.from({ length: 6 }, (_, i) => {
    const start = startOfMonth(subMonths(now, 5 - i));
    const end = startOfMonth(addMonths(start, 1));
    return {
      label: format(start, "MMM"),
      count: tenants.filter((t) => t.createdAt >= start && t.createdAt < end).length,
    };
  });

  const byModel = new Map<string, OwnerScanModelRow>();
  for (const s of scans30) {
    const row =
      byModel.get(s.model) ??
      { model: s.model, scans: 0, failed: 0, published: 0, avgInputTokens: 0, avgOutputTokens: 0, avgSeconds: 0, cost: 0 };
    row.scans++;
    if (s.error) row.failed++;
    if (s.eventId) row.published++;
    row.avgInputTokens += s.inputTokens ?? 0;
    row.avgOutputTokens += s.outputTokens ?? 0;
    row.avgSeconds += (s.latencyMs ?? 0) / 1000;
    row.cost += scanCost(s.model, s.inputTokens ?? 0, s.outputTokens ?? 0);
    byModel.set(s.model, row);
  }
  const scansByModel = [...byModel.values()].map((r) => ({
    ...r,
    avgInputTokens: Math.round(r.avgInputTokens / r.scans),
    avgOutputTokens: Math.round(r.avgOutputTokens / r.scans),
    avgSeconds: r.avgSeconds / r.scans,
  }));

  const correct = new Map<Field, number>(FIELDS.map((f) => [f, 0]));
  let scoredCount = 0;
  for (const s of scored) {
    if (!s.event || !s.fields || typeof s.fields !== "object") continue;
    const zone = validTimeZone(s.tenant.timezone);
    const e = s.event;
    const score = scoreFlyer(s.fields as Record<string, unknown>, {
      startLocal: e.dateOnly ? toZonedDateInput(e.startAt, zone) : toZonedInput(e.startAt, zone),
      endLocal: e.endAt && !e.dateOnly ? toZonedInput(e.endAt, zone) : "",
      title: e.title,
      locationName: e.locationName ?? "",
      address: e.address ?? "",
      cost: e.cost ?? "",
    });
    scoredCount++;
    for (const f of FIELDS) if (score[f]) correct.set(f, (correct.get(f) ?? 0) + 1);
  }

  return {
    asOf: now.getTime(),
    totals: {
      calendars: tenants.length,
      newCalendars30: tenants.filter((t) => t.createdAt >= since30).length,
      activeCalendars30: calendars.filter((c) => c.lastActivity && c.lastActivity >= since30).length,
      events30: calendars.reduce((s, c) => s + c.events30, 0),
      views30: calendars.reduce((s, c) => s + c.views30, 0),
      scans30: scans30.length,
      scanCost30: scansByModel.reduce((s, r) => s + r.cost, 0),
    },
    signupsByMonth,
    scansByModel,
    accuracy: {
      scored: scoredCount,
      byField: FIELDS.map((field) => ({ field, strict: STRICT_FIELDS.includes(field), correct: correct.get(field) ?? 0 })),
    },
    calendars,
  };
}
