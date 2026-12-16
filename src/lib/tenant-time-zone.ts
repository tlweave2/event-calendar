import { pickTimeZone } from "@/lib/event-time";
import { getGoogleCalendarTimeZone } from "@/lib/google-calendar";

/**
 * The time zone a tenant's public embeds show events in: the tenant's chosen
 * zone, else its Google Calendar's zone, else undefined (the viewer's local
 * time). See pickTimeZone.
 */
export async function getTenantTimeZone(tenant: {
  id: string;
  timezone: string | null;
  googleCalendarIcsUrl?: string | null;
}): Promise<string | undefined> {
  const feedZone = await getGoogleCalendarTimeZone(tenant.id, tenant.googleCalendarIcsUrl);
  return pickTimeZone(tenant.timezone, feedZone);
}
