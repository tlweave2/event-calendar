// Server-only helper. Deliberately NOT a "use server" module: exporting it as
// a server action would let anyone create approved events on any tenant.
import { addMonths, addWeeks } from "date-fns";
import { inZone } from "@/lib/event-time";
import { prisma } from "@/lib/prisma";

export type RecurrenceRule = "weekly" | "biweekly" | "monthly";

export async function createEventSeries(input: {
  tenantId: string;
  title: string;
  description?: string;
  startAt: Date;
  endAt?: Date | null;
  dateOnly?: boolean;
  locationName?: string;
  address?: string;
  categoryId?: string;
  cost?: string;
  ticketUrl?: string;
  imageUrl?: string;
  thumbnailUrl?: string;
  submitterName?: string;
  submitterEmail?: string;
  status?: "PENDING" | "APPROVED";
  rule: RecurrenceRule;
  occurrences: number;
  /** The organization's zone: repeats keep the same local time across daylight saving changes. */
  zone?: string;
}): Promise<{ success: true; seriesId: string } | { success: false; error: string }> {
  const { rule, occurrences, startAt, endAt, tenantId, zone, status = "PENDING", ...eventData } = input;

  const count = Math.min(Math.max(occurrences, 1), 52);
  const duration = endAt && !eventData.dateOnly ? endAt.getTime() - startAt.getTime() : null;

  const dates: Date[] = [];
  for (let index = 0; index < count; index++) {
    const opts = inZone(zone);
    const date =
      rule === "weekly"
        ? addWeeks(startAt, index, opts)
        : rule === "biweekly"
          ? addWeeks(startAt, index * 2, opts)
          : addMonths(startAt, index, opts);
    dates.push(new Date(date.getTime()));
  }

  try {
    const series = await prisma.$transaction(async (tx) => {
      const createdSeries = await tx.eventSeries.create({
        data: { tenantId, rule },
      });

      await tx.event.createMany({
        data: dates.map((date, index) => ({
          tenantId,
          title: eventData.title,
          description: eventData.description ?? null,
          startAt: date,
          endAt: duration !== null ? new Date(date.getTime() + duration) : null,
          locationName: eventData.locationName ?? null,
          address: eventData.address ?? null,
          categoryId: eventData.categoryId || null,
          cost: eventData.cost ?? null,
          ticketUrl: eventData.ticketUrl || null,
          imageUrl: eventData.imageUrl ?? null,
          thumbnailUrl: eventData.thumbnailUrl || null,
          dateOnly: eventData.dateOnly ?? false,
          submitterName: eventData.submitterName ?? null,
          submitterEmail: eventData.submitterEmail ?? null,
          status,
          seriesId: createdSeries.id,
          seriesIndex: index + 1,
        })),
      });

      return createdSeries;
    });

    return { success: true, seriesId: series.id };
  } catch (err) {
    console.error("[create-event-series] failed:", err);
    return { success: false, error: "Failed to create series" };
  }
}
