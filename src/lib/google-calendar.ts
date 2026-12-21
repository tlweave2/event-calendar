import { parseICS, expandEvents, parseCalendarTimeZone } from "@/lib/ics-parser";
import type { EventWithCategory } from "@/lib/prisma-tenant";
import { safeFetch } from "@/lib/safe-fetch";
import { feedDateOnlyLastDay } from "@/lib/event-time";

const EXPANSION_MONTHS = 12;
const REVALIDATE_SECONDS = 600;
// How far back Google events are kept. The month grid shows past events
// (faded), so keep about three months; upcoming-only lists drop the rest.
const LOOKBACK_DAYS = 92;
const GCAL_PREFIX = "gcal_";

export function isGoogleEventId(id: string): boolean {
  return id.startsWith(GCAL_PREFIX);
}

export type GoogleEvent = EventWithCategory & { source: "google" };

// Fetches the feed text. Responses are cached by Next's data cache, so the
// events and the time zone lookups share one request.
async function fetchFeed(tenantId: string, icsUrl: string): Promise<string | null> {
  try {
    const res = await safeFetch(icsUrl, {
      next: { revalidate: REVALIDATE_SECONDS, tags: [`gcal-${tenantId}`] },
      headers: { "User-Agent": "Eventful/1.0" },
    });
    if (!res.ok) {
      console.error(`[gcal] feed ${res.status} for tenant ${tenantId}`);
      return null;
    }
    return await res.text();
  } catch (err) {
    console.error("[gcal] fetch failed:", err);
    return null;
  }
}

/** The Google Calendar's own time zone (X-WR-TIMEZONE), or null. */
export async function getGoogleCalendarTimeZone(
  tenantId: string,
  icsUrl: string | null | undefined,
): Promise<string | null> {
  if (!icsUrl) return null;
  const raw = await fetchFeed(tenantId, icsUrl);
  return raw ? parseCalendarTimeZone(raw) : null;
}

export async function getGoogleCalendarEvents(
  tenantId: string,
  icsUrl: string | null | undefined,
): Promise<GoogleEvent[]> {
  if (!icsUrl) return [];

  const raw = await fetchFeed(tenantId, icsUrl);
  if (raw === null) return [];

  let events;
  try {
    const parsed = parseICS(raw);
    const now = new Date();
    const windowStart = new Date(now.getTime() - LOOKBACK_DAYS * 86_400_000);
    const windowEnd = new Date(now);
    windowEnd.setMonth(windowEnd.getMonth() + EXPANSION_MONTHS);
    events = expandEvents(parsed, windowStart, windowEnd);
  } catch (err) {
    console.error("[gcal] parse/expand failed:", err);
    return [];
  }

  return events.map((ev) => {
    const id = `${GCAL_PREFIX}${ev.uid}_${ev.start.getTime()}`;
    return {
      id,
      title: ev.summary?.trim() || "Untitled event",
      description: ev.description,
      startAt: ev.start,
      endAt: ev.dateOnly ? feedDateOnlyLastDay(ev.start, ev.end) : ev.end,
      dateOnly: ev.dateOnly,
      locationName: ev.location,
      address: null,
      imageUrl: null,
      thumbnailUrl: null,
      ticketUrl: ev.url,
      cost: null,
      status: "APPROVED" as const,
      submitterName: null,
      submitterEmail: null,
      seriesId: null,
      seriesIndex: null,
      categoryId: null,
      tenantId,
      createdAt: ev.start,
      updatedAt: ev.start,
      category: null,
      source: "google" as const,
    };
  });
}
