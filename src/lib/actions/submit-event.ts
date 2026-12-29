"use server";

import { prisma } from "@/lib/prisma";
import { auth } from "@/lib/auth";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { sendAdminNotification, sendSubmissionConfirmation } from "@/lib/email";
import { mayEmail } from "@/lib/email-guard";
import { verifyTurnstile } from "@/lib/turnstile";
import { checkEventLimit } from "@/lib/plan-limits";
import { createEventSeries } from "./create-event-series";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { demoFormError, isDemoTenant } from "@/lib/demo-guard";
import { deliverWebhook } from "@/lib/webhook";
import { linkFlyerExtraction } from "@/lib/flyer-extraction-log";
import { LIMITS, checkFormToken, consumeRateLimits, getClientIp } from "@/lib/spam-guard";

const submitEventSchema = z.object({
  tenantSlug: z.string(),
  title: z.string().min(3).max(255),
  description: z.string().max(5000).optional(),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().optional(),
  locationName: z.string().max(255).optional(),
  address: z.string().optional(),
  categoryId: z.string().uuid().optional(),
  submitterName: z.string().max(255),
  submitterEmail: z.string().email(),
  ticketUrl: z.string().url().optional().or(z.literal("")),
  cost: z.string().max(100).optional(),
  imageUrl: z.string().optional(),
  thumbnailUrl: z.string().optional(),
  dateOnly: z.boolean().optional(),
  recurrence: z.enum(["weekly", "biweekly", "monthly"]).optional(),
  occurrences: z.number().int().min(1).max(52).optional(),
  // Anti-spam: signed render timestamp, and a hidden field people never fill.
  formToken: z.string().max(200).optional(),
  website: z.string().max(500).optional(),
  turnstileToken: z.string().max(2048).optional(),
  // The AI flyer scan that filled this form, if any.
  extractionId: z.string().uuid().optional(),
});

export type SubmitEventInput = z.infer<typeof submitEventSchema>;

type SubmitResult =
  | { success: true; eventId: string }
  | { success: false; errors: Record<string, string[]>; limitReached?: boolean };

export async function submitEvent(input: SubmitEventInput): Promise<SubmitResult> {
  const parsed = submitEventSchema.safeParse(input);

  if (!parsed.success) {
    return {
      success: false,
      errors: parsed.error.flatten().fieldErrors,
    };
  }

  const { tenantSlug, formToken, website, turnstileToken, extractionId, ...data } = parsed.data;

  const tenant = await prisma.tenant.findUnique({
    where: { slug: tenantSlug },
  });

  if (!tenant) {
    return { success: false, errors: { tenantSlug: ["Tenant not found"] } };
  }

  if (isDemoTenant(tenant.id, tenant.slug)) {
    return demoFormError();
  }

  const limitCheck = await checkEventLimit(tenant.id);
  if (!limitCheck.allowed) {
    return {
      success: false,
      limitReached: true,
      errors: {
        _form: [
          `This calendar has reached its monthly limit of ${limitCheck.limit} events. The calendar administrator can upgrade to Pro for unlimited events.`,
        ],
      },
    };
  }

  // Auto-approve only when the request comes from a signed-in admin/owner of
  // this tenant. The submitterEmail field is user-supplied and can't be trusted.
  const session = await auth();
  const isAdmin =
    session?.user?.tenantId === tenant.id &&
    (session.user.role === "OWNER" || session.user.role === "ADMIN");
  const status = isAdmin ? "APPROVED" : "PENDING";

  if (!isAdmin) {
    // Bots that fill the hidden field or post faster than a person could type
    // get a normal-looking success so they have no signal to adapt to.
    const tokenCheck = checkFormToken(formToken, tenant.id);
    if (website || tokenCheck === "too_fast") {
      return { success: true, eventId: "" };
    }
    if (tokenCheck !== "ok") {
      return {
        success: false,
        errors: { _form: ["This form has expired. Please reload the page and try again."] },
      };
    }

    const ip = await getClientIp();
    if (!(await verifyTurnstile(turnstileToken, ip))) {
      return {
        success: false,
        errors: { _form: ["Please complete the verification check and try again."] },
      };
    }

    const allowed = await consumeRateLimits([
      { rule: LIMITS.submitPerIp, value: ip },
      { rule: LIMITS.submitPerEmail, value: `${tenant.id}:${data.submitterEmail}` },
    ]);
    if (!allowed) {
      return {
        success: false,
        errors: {
          _form: ["You've sent several events in a short time. Please wait a while and try again."],
        },
      };
    }
  }

  if (data.recurrence && data.occurrences && data.occurrences > 1) {
    const seriesResult = await createEventSeries({
      tenantId: tenant.id,
      title: data.title,
      description: data.description,
      startAt: new Date(data.startAt),
      endAt: data.endAt && !data.dateOnly ? new Date(data.endAt) : null,
      locationName: data.locationName,
      address: data.address,
      categoryId: data.categoryId || undefined,
      submitterName: data.submitterName,
      submitterEmail: data.submitterEmail,
      ticketUrl: data.ticketUrl || undefined,
      cost: data.cost,
      imageUrl: data.imageUrl,
      thumbnailUrl: data.thumbnailUrl,
      dateOnly: data.dateOnly,
      rule: data.recurrence,
      occurrences: data.occurrences,
      zone: await getTenantTimeZone(tenant),
      status,
    });

    if (!seriesResult.success) {
      return { success: false, errors: { _form: ["Failed to create recurring series."] } };
    }

    const firstEvent = await prisma.event.findFirst({
      where: { seriesId: seriesResult.seriesId },
      orderBy: { seriesIndex: "asc" },
      select: { id: true },
    });

    if (await mayEmail(tenant, data.submitterEmail, LIMITS.confirmPerEmail)) {
      sendSubmissionConfirmation({
        to: data.submitterEmail,
        eventId: firstEvent?.id ?? seriesResult.seriesId,
        tenantName: tenant.name,
      }).catch((err) =>
        console.error("[email] submission confirmation failed:", err)
      );
    }

    if (!isAdmin && !tenant.isDemoSandbox) {
      const admins = await prisma.user.findMany({
        where: { tenantId: tenant.id },
        select: { email: true },
      });

      const adminUrl = `${process.env.NEXTAUTH_URL ?? "https://www.useventful.com"}/admin`;

      admins.forEach(({ email }) => {
        sendAdminNotification({
          to: email,
          eventTitle: `${data.title} (recurring ${data.recurrence})`,
          submitterName: data.submitterName,
          tenantName: tenant.name,
          adminUrl,
        }).catch((err) =>
          console.error("[email] admin notification failed:", err)
        );
      });
    }

    // Fire webhook for event.created (series) — non-blocking
    if (firstEvent?.id) {
      deliverWebhook(tenant.id, {
        type: "event.created",
        payload: {
          eventId: firstEvent.id,
          title: data.title,
          occurrences: data.occurrences,
          recurrence: data.recurrence,
        },
      }).catch((err) => console.error("[webhook] event.created (series) failed:", err));
    }

    await linkFlyerExtraction(extractionId, tenant.id, firstEvent?.id);

    revalidatePath(`/embed/${tenantSlug}/calendar`);
    return { success: true, eventId: firstEvent?.id ?? "" };
  }

  const event = await prisma.event.create({
    data: {
      tenantId: tenant.id,
      title: data.title,
      description: data.description,
      startAt: new Date(data.startAt),
      endAt: data.endAt && !data.dateOnly ? new Date(data.endAt) : null,
      locationName: data.locationName,
      address: data.address,
      categoryId: data.categoryId || null,
      submitterName: data.submitterName,
      submitterEmail: data.submitterEmail,
      ticketUrl: data.ticketUrl || null,
      cost: data.cost,
      imageUrl: data.imageUrl,
      thumbnailUrl: data.thumbnailUrl || null,
      dateOnly: data.dateOnly ?? false,
      status,
    },
  });

  // Fire confirmation email - non-blocking
  if (await mayEmail(tenant, data.submitterEmail, LIMITS.confirmPerEmail)) {
    sendSubmissionConfirmation({
      to: data.submitterEmail,
      eventId: event.id,
      tenantName: tenant.name,
    }).catch((err) =>
      console.error("[email] submission confirmation failed:", err)
    );
  }

  if (!isAdmin && !tenant.isDemoSandbox) {
    const admins = await prisma.user.findMany({
      where: { tenantId: tenant.id },
      select: { email: true },
    });

    const adminUrl = `${process.env.NEXTAUTH_URL ?? "https://www.useventful.com"}/admin`;

    admins.forEach(({ email }) => {
      sendAdminNotification({
        to: email,
        eventTitle: data.title,
        submitterName: data.submitterName,
        tenantName: tenant.name,
        adminUrl,
      }).catch((err) =>
        console.error("[email] admin notification failed:", err)
      );
    });
  }

  // Fire webhook for event.created — non-blocking
  deliverWebhook(tenant.id, {
    type: "event.created",
    payload: {
      eventId: event.id,
      title: event.title,
      startAt: event.startAt.toISOString(),
      endAt: event.endAt?.toISOString() ?? null,
      status: event.status,
    },
  }).catch((err) => console.error("[webhook] event.created failed:", err));

  await linkFlyerExtraction(extractionId, tenant.id, event.id);

  revalidatePath(`/embed/${tenantSlug}/calendar`);

  return { success: true, eventId: event.id };
}
