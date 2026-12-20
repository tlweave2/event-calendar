import { pickTimeZone, validTimeZone } from "@/lib/event-time";
import { getGoogleCalendarTimeZone } from "@/lib/google-calendar";
import { prisma } from "@/lib/prisma";

/**
 * The time zone a tenant's events are shown and entered in: the zone the
 * tenant saved, else (only if that isn't valid) its Google Calendar's zone,
 * else undefined. See pickTimeZone.
 */
export async function getTenantTimeZone(tenant: {
  id: string;
  timezone: string | null;
  googleCalendarIcsUrl?: string | null;
}): Promise<string | undefined> {
  const saved = validTimeZone(tenant.timezone);
  if (saved) return saved;
  const feedZone = await getGoogleCalendarTimeZone(tenant.id, tenant.googleCalendarIcsUrl);
  return pickTimeZone(tenant.timezone, feedZone);
}

/** getTenantTimeZone for a tenant id, for admin pages and server actions. */
export async function getTenantTimeZoneById(tenantId: string): Promise<string | undefined> {
  const tenant = await prisma.tenant.findUnique({
    where: { id: tenantId },
    select: { id: true, timezone: true, googleCalendarIcsUrl: true },
  });
  return tenant ? getTenantTimeZone(tenant) : undefined;
}
