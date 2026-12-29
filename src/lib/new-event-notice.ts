// Tells a calendar's team that events are waiting, at most once a day each.
import { prisma } from "@/lib/prisma";
import { sendAdminNotification } from "@/lib/email";
import { LIMITS, consumeRateLimits } from "@/lib/spam-guard";

export async function notifyNewEvent(tenant: {
  id: string;
  name: string;
  isDemoSandbox: boolean;
}): Promise<void> {
  if (tenant.isDemoSandbox) return;

  try {
    const team = await prisma.user.findMany({
      where: { tenantId: tenant.id },
      select: { email: true },
    });
    const adminUrl = `${process.env.NEXTAUTH_URL ?? "https://www.useventful.com"}/admin`;

    for (const { email } of team) {
      const rule = LIMITS.newEventNotice;
      if (!(await consumeRateLimits([{ rule, value: `${tenant.id}:${email}` }]))) continue;
      await sendAdminNotification({ to: email, tenantName: tenant.name, adminUrl });
    }
  } catch (err) {
    // The event is already saved; a failed notice mustn't fail the submission.
    console.error("[email] admin notification failed:", err);
  }
}
