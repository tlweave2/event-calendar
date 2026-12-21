"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEMO_LOCK_MESSAGE, isDemoTenant } from "@/lib/demo-guard";
import { deliverWebhook } from "@/lib/webhook";
import { dayKey, formatInZone, fromZonedInput } from "@/lib/event-time";
import { getTenantTimeZoneById } from "@/lib/tenant-time-zone";

const schema = z.object({
  eventId: z.string().uuid(),
  scope: z.enum(["one", "following"]),
  title: z.string().min(3).max(255),
  description: z.string().optional(),
  startAt: z.string().min(1),
  endAt: z.string().optional(),
  locationName: z.string().optional(),
  address: z.string().optional(),
  categoryId: z.string().optional(),
  cost: z.string().optional(),
  ticketUrl: z.string().url().optional().or(z.literal("")),
  imageUrl: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  dateOnly: z.boolean().optional(),
});

export async function updateEventSeries(input: z.infer<typeof schema>) {
  const session = await auth();
  if (!session) return { success: false, error: "Unauthorized" };

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.user.tenantId },
    select: { id: true, slug: true },
  });
  if (tenant && isDemoTenant(tenant.id, tenant.slug)) {
    return { success: false, error: DEMO_LOCK_MESSAGE };
  }

  const parsed = schema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid input" };

  const { eventId, scope, ...data } = parsed.data;

  const event = await prisma.event.findFirst({
    where: { id: eventId, tenantId: session.user.tenantId },
  });
  if (!event) return { success: false, error: "Event not found" };

  const sharedData = {
    title: data.title,
    description: data.description ?? null,
    locationName: data.locationName ?? null,
    address: data.address ?? null,
    categoryId: data.categoryId || null,
    cost: data.cost ?? null,
    ticketUrl: data.ticketUrl || null,
    imageUrl: data.imageUrl ?? null,
    thumbnailUrl: data.thumbnailUrl || null,
    dateOnly: data.dateOnly ?? false,
    // Events with no set time have no end, in the whole series when it applies.
    ...(data.dateOnly ? { endAt: null } : {}),
  };

  const thisInstanceData = {
    ...sharedData,
    startAt: new Date(data.startAt),
    endAt: data.endAt && !data.dateOnly ? new Date(data.endAt) : null,
  };

  if (scope === "one" || !event.seriesId || event.seriesIndex === null) {
    await prisma.event.update({
      where: { id: eventId },
      data: thisInstanceData,
    });
  } else if (event.dateOnly && !data.dateOnly) {
    // The series is getting a set time again. The following events are stored
    // at midnight, so give each one the edited event's time of day (and
    // length) on its own date, in the organization's zone.
    const zone = await getTenantTimeZoneById(session.user.tenantId);
    const following = await prisma.event.findMany({
      where: {
        seriesId: event.seriesId,
        seriesIndex: { gt: event.seriesIndex },
        tenantId: session.user.tenantId,
      },
      select: { id: true, startAt: true },
    });
    const timeOfDay = formatInZone(thisInstanceData.startAt, "HH:mm", zone);
    const duration = thisInstanceData.endAt
      ? thisInstanceData.endAt.getTime() - thisInstanceData.startAt.getTime()
      : null;
    await prisma.$transaction([
      prisma.event.update({
        where: { id: eventId },
        data: thisInstanceData,
      }),
      ...following.map((f) => {
        const startAt = fromZonedInput(`${dayKey(f.startAt, zone)}T${timeOfDay}`, zone);
        return prisma.event.update({
          where: { id: f.id },
          data: {
            ...sharedData,
            startAt,
            endAt: duration !== null ? new Date(startAt.getTime() + duration) : null,
          },
        });
      }),
    ]);
  } else {
    await prisma.$transaction([
      prisma.event.update({
        where: { id: eventId },
        data: thisInstanceData,
      }),
      prisma.event.updateMany({
        where: {
          seriesId: event.seriesId,
          seriesIndex: { gt: event.seriesIndex },
          tenantId: session.user.tenantId,
        },
        data: sharedData,
      }),
    ]);
  }

  await prisma.auditLog.create({
    data: {
      tenantId: session.user.tenantId,
      userId: session.user.id,
      eventId,
      action: "event.edited",
      metadata: { scope, seriesId: event.seriesId },
    },
  });

  // Fire webhook for event.updated (series) — non-blocking
  deliverWebhook(session.user.tenantId, {
    type: "event.updated",
    payload: {
      eventId,
      title: data.title,
      startAt: new Date(data.startAt).toISOString(),
      endAt: data.endAt ? new Date(data.endAt).toISOString() : null,
      scope,
    },
  }).catch((err) => console.error("[webhook] event.updated (series) failed:", err));
  revalidatePath("/admin/events");
  revalidatePath(`/admin/events/${eventId}`);

  return { success: true };
}
