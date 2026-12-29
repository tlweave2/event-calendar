import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

/** Where Google signup lands: setup for a new calendar, the dashboard otherwise. */
export default async function SignupCompletePage() {
  const session = await auth();
  if (!session) redirect("/signup");

  const tenant = await prisma.tenant.findUnique({
    where: { id: session.user.tenantId },
    select: { slug: true, createdAt: true },
  });
  const isNew = tenant && Date.now() - tenant.createdAt.getTime() < 5 * 60 * 1000;
  redirect(isNew ? `/setup/${tenant.slug}` : "/admin");
}
