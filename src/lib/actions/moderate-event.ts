"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sendModerationNotice } from "@/lib/email";
import { mayEmail } from "@/lib/email-guard";
import { DEMO_LOCK_MESSAGE, isDemoTenant } from "@/lib/demo-guard";
import { deliverWebhook } from "@/lib/webhook";

const moderateSchema = z.object({
  eventId: z.string().uuid(),
  action: z.enum(["APPROVED", "REJECTED", "PENDING"]),
});

export async function moderateEvent(input: {
  eventId: string;
  action: "APPROVED" | "REJECTED" | "PENDING";
}) {
  const session = await auth();
  if (!session) return { success: false, error: "Unauthorized" };

  const parsed = moderateSchema.safeParse(input);
  if (!parsed.success) return { success: false, error: "Invalid input" };

  const { eventId, action } = parsed.data;
  const tenantId = session.user.tenantId;

  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, slug: true },
  });
  if (tenant && isDemoTenant(tenant.id, tenant.slug)) {
    return { success: false, error: DEMO_LOCK_MESSAGE };
  }

  // Confirm event belongs to this tenant
  const event = await prisma.event.findFirst({
    where: { id: eventId, tenantId },
  });
  if (!event) return { success: false, error: "Event not found" };

  await prisma.$transaction([
    prisma.event.update({
      where: { id: eventId },
      data: { status: action },
    }),
    prisma.auditLog.create({
      data: {
        tenantId,
        userId: session.user.id,
        eventId,
        action: `event.${action.toLowerCase()}`,
      },
    }),
  ]);

  // Fetch submitter details for notification
  const updatedEvent = await prisma.event.findUnique({
    where: { id: eventId },
    include: { tenant: true },
  });

  // Fire webhook for event.approved — non-blocking
  if (action === "APPROVED" && updatedEvent) {
    deliverWebhook(tenantId, {
      type: "event.approved",
      payload: {
        eventId: updatedEvent.id,
        title: updatedEvent.title,
        startAt: updatedEvent.startAt.toISOString(),
        endAt: updatedEvent.endAt?.toISOString() ?? null,
        status: updatedEvent.status,
        submitterEmail: updatedEvent.submitterEmail,
      },
    }).catch((err) => console.error("[webhook] event.approved failed:", err));
  }

  if (
    updatedEvent?.submitterEmail &&
    action !== "PENDING" &&
    (await mayEmail(updatedEvent.tenant, updatedEvent.submitterEmail))
  ) {
    const calendarUrl = `${process.env.NEXTAUTH_URL}/embed/${updatedEvent.tenant.slug}/calendar`;

    sendModerationNotice({
      to: updatedEvent.submitterEmail,
      submitterName: updatedEvent.submitterName ?? "there",
      eventTitle: updatedEvent.title,
      tenantName: updatedEvent.tenant.name,
      action: action === "APPROVED" ? "approved" : "rejected",
      calendarUrl,
    }).catch((err) =>
      console.error("[email] moderation notice failed:", err)
    );
  }

  revalidatePath("/admin");
  revalidatePath("/admin/events");

  return { success: true };
}
