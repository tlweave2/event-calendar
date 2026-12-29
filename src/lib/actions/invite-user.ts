"use server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { sendInviteEmail } from "@/lib/email";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { checkAdminUserLimit } from "@/lib/plan-limits";
import { Role } from "@generated/prisma/enums";
import { isDemoTenant } from "@/lib/demo-guard";
import { canInvite } from "@/lib/invite-rules";
import { mayEmail } from "@/lib/email-guard";
import { LIMITS, consumeRateLimits } from "@/lib/spam-guard";

const inviteSchema = z.object({
  email: z.string().email(),
  role: z.enum(["OWNER", "ADMIN", "EDITOR"]),
});

function getInviteBaseUrl() {
  return process.env.NEXTAUTH_URL ?? "http://localhost:3001";
}

export async function inviteUser(
  input: FormData | { email: string; role: Role }
) : Promise<void> {
  const session = await auth();
  if (!session) return;

  const payload =
    input instanceof FormData
      ? {
          email: String(input.get("email") ?? ""),
          role: String(input.get("role") ?? "ADMIN").toUpperCase(),
        }
      : input;

  const parsed = inviteSchema.safeParse(payload);
  if (!parsed.success) {
    redirect("/admin/settings?invite_error=Invalid+email+or+role.");
  }

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.user.tenantId },
  });
  if (!tenant) return;
  if (tenant.isDemoSandbox || isDemoTenant(tenant.id, tenant.slug)) {
    redirect("/admin/settings?invite_error=Invites+are+disabled+in+demo+mode.");
  }

  // Read roles from the database: the one in the session can be out of date.
  const [inviter, existing] = await Promise.all([
    prisma.user.findFirst({
      where: { id: session.user.id, tenantId: tenant.id },
      select: { role: true },
    }),
    prisma.user.findFirst({
      where: { tenantId: tenant.id, email: parsed.data.email.toLowerCase() },
      select: { role: true },
    }),
  ]);
  if (!canInvite(inviter?.role, parsed.data.role, existing?.role)) {
    redirect("/admin/settings?invite_error=Your+role+does+not+allow+that+invite.");
  }

  const userLimit = await checkAdminUserLimit(tenant.id);
  if (!userLimit.allowed) {
    redirect("/admin/settings?invite_error=User+limit+reached+for+your+plan.");
  }

  const email = parsed.data.email.toLowerCase();
  if (
    !(await consumeRateLimits([{ rule: LIMITS.invitesPerTenant, value: tenant.id }])) ||
    !(await mayEmail(tenant, email, LIMITS.inviteePerEmail))
  ) {
    redirect("/admin/settings?invite_error=Too+many+invites.+Please+try+again+tomorrow.");
  }
  const role = parsed.data.role;
  const token = `${role.toLowerCase()}.${crypto.randomUUID()}`;
  const identifier = `${tenant.id}:${email}`;
  const expires = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7);
  const inviteUrl = `${getInviteBaseUrl()}/accept-invite?token=${encodeURIComponent(token)}`;

  await prisma.verificationToken.create({
    data: {
      identifier,
      token,
      expires,
    },
  });

  await prisma.auditLog.create({
    data: {
      tenantId: tenant.id,
      userId: session.user.id,
      action: "user.invited",
      metadata: { email, role, inviteUrl },
    },
  });

  await sendInviteEmail({
    to: email,
    tenantName: tenant.name,
    role,
    inviteUrl,
  });

  revalidatePath("/admin/settings");
  redirect("/admin/settings?invited=1");
}