import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { headers } from "next/headers";
import AdminSidebar from "./AdminSidebar";
import DemoBanner from "./DemoBanner";
import { TimeZoneProvider } from "@/lib/time-zone-context";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { isOwnerEmail } from "@/lib/owner";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const hdrs = await headers();
  const pathname = hdrs.get("x-pathname") ?? "";

  // Never render admin chrome on the login, accept-invite or password-reset
  // pages. The proxy sets x-pathname on every request so this check is reliable.
  if (
    pathname.startsWith("/admin/login") ||
    pathname.startsWith("/admin/accept-invite") ||
    pathname.startsWith("/admin/forgot-password") ||
    pathname.startsWith("/admin/reset-password")
  ) {
    return <>{children}</>;
  }

  const session = await auth();
  if (!session) {
    return <>{children}</>;
  }

  const [pendingCount, tenant] = await Promise.all([
    prisma.event.count({
      where: { tenantId: session.user.tenantId, status: "PENDING" },
    }),
    prisma.tenant.findUnique({
      where: { id: session.user.tenantId },
      select: {
        id: true,
        slug: true,
        name: true,
        isDemoSandbox: true,
        plan: true,
        timezone: true,
        googleCalendarIcsUrl: true,
      },
    }),
  ]);

  const zone = tenant ? await getTenantTimeZone(tenant) : undefined;

  return (
    <TimeZoneProvider zone={zone}>
    <div className="app-ui min-h-screen">
      <AdminSidebar
        tenantName={tenant?.name ?? "Event Calendar"}
        tenantSlug={tenant?.slug ?? ""}
        plan={tenant?.plan ?? "FREE"}
        email={session.user.email ?? ""}
        pendingCount={pendingCount}
        isOwner={isOwnerEmail(session.user.email)}
      />
      <main className="min-h-screen pt-14 md:pt-0 md:pl-60">
        {tenant?.isDemoSandbox && <DemoBanner />}
        {children}
      </main>
    </div>
    </TimeZoneProvider>
  );
}
