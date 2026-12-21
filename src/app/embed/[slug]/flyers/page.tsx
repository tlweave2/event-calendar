export const dynamic = "force-dynamic";

import { TimeZoneProvider } from "@/lib/time-zone-context";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { getTenantBySlug } from "@/lib/tenant";
import { getMergedApprovedEvents } from "@/lib/merged-events";
import { recordPageView } from "@/lib/page-views";
import { notFound } from "next/navigation";
import FlyerGrid from "./FlyerGrid";

export default async function FlyersPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;

  const tenant = await getTenantBySlug(slug);
  if (!tenant) notFound();
  const zone = await getTenantTimeZone(tenant);

  void recordPageView(tenant.id, "events");

  const allEvents = await getMergedApprovedEvents(tenant);

  // Only events that have a flyer image
  const flyerEvents = allEvents
    .filter((e) => !!e.imageUrl)
    .map((e) => ({
      id: e.id,
      title: e.title,
      startAt: e.startAt,
      dateOnly: e.dateOnly,
      imageUrl: e.imageUrl!,
      locationName: e.locationName,
      category: e.category,
    }));

  const param = (key: string) => {
    const value = sp[key];
    if (Array.isArray(value)) return value[0];
    return value;
  };

  const font = param("font") ?? tenant.embedFontFamily ?? undefined;
  const bgColor = param("bg") ?? tenant.embedBgColor ?? undefined;
  const darkMode =
    param("dark") === "true" || (param("dark") === undefined && tenant.embedDarkMode);

  const fontLink =
    font && font !== "system-ui"
      ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(font)}:wght@300;400;500;600;700&display=swap`
      : null;

  const bgStyle =
    bgColor === "transparent"
      ? "transparent"
      : bgColor ?? (darkMode ? "#111827" : "#f9fafb");

  return (
    <div
      className="min-h-screen px-4 py-6"
      style={{
        backgroundColor: bgStyle,
        fontFamily:
          font === "system-ui"
            ? "system-ui, sans-serif"
            : font
              ? `"${font}", system-ui, sans-serif`
              : undefined,
        color: darkMode ? "#f3f4f6" : undefined,
      }}
    >
      {fontLink && (
        // eslint-disable-next-line @next/next/no-page-custom-font
        <link rel="stylesheet" href={fontLink} />
      )}
      <div className="mx-auto max-w-2xl">
        <TimeZoneProvider zone={zone}>
          <FlyerGrid
            events={flyerEvents}
            tenantSlug={slug}
            primaryColor={tenant.primaryColor}
            darkMode={darkMode}
          />
        </TimeZoneProvider>
      </div>
    </div>
  );
}
