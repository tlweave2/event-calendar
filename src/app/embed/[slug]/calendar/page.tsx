export const dynamic = "force-dynamic";

import { TimeZoneProvider } from "@/lib/time-zone-context";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { getTenantBySlug } from "@/lib/tenant";
import { hasFeature } from "@/lib/plans";
import { getMergedApprovedEvents } from "@/lib/merged-events";
import { recordPageView } from "@/lib/page-views";
import { notFound } from "next/navigation";
import Image from "next/image";
import EmbedFrame from "@/app/embed/[slug]/calendar/EmbedFrame";
import { CARD_STYLES, type CardStyle } from "@/lib/embed-styles";
import CalendarView from "./CalendarView";

export default async function CalendarPage({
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

  void recordPageView(tenant.id, "calendar");

  const events = await getMergedApprovedEvents(tenant);

  const param = (key: string) => {
    const value = sp[key];
    if (Array.isArray(value)) return value[0];
    return value;
  };

  const minimal =
    param("minimal") === "true" ||
    (param("minimal") === undefined && (tenant.embedHideHeader ?? false));
  const font = param("font") ?? tenant.embedFontFamily ?? undefined;
  const viewRaw = param("view") ?? tenant.embedDefaultView ?? "grid";
  const defaultView = viewRaw === "grid" ? "grid" : "list";
  const styleParam = param("style");
  const cardStyle =
    styleParam && CARD_STYLES.includes(styleParam as CardStyle)
      ? (styleParam as CardStyle)
      : CARD_STYLES.includes(tenant.embedCardStyle as CardStyle)
        ? (tenant.embedCardStyle as CardStyle)
        : "modern";
  const hideSearch =
    param("hideSearch") === "true" ||
    (param("hideSearch") === undefined && tenant.embedHideSearch);
  const hideCategories =
    param("hideCategories") === "true" ||
    (param("hideCategories") === undefined && tenant.embedHideCategories);
  const hideSubmit =
    param("hideSubmit") === "true" ||
    (param("hideSubmit") === undefined && tenant.embedHideSubmit);
  const flyersParam = param("flyers");
  const showFlyerGallery =
    flyersParam === "true"
      ? true
      : flyersParam === "false"
        ? false
        : tenant.embedShowFlyerGallery;
  const showBadge = !hasFeature(tenant.plan, "removeBadge");
  // Quick date filters (Today, This weekend…) show unless turned off.
  const hideDateFilters = param("hideDateFilters") === "true";
  const bgColor = param("bg") ?? tenant.embedBgColor ?? undefined;
  const darkMode =
    param("dark") === "true" ||
    (param("dark") === undefined && tenant.embedDarkMode);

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
      className={`min-h-screen px-4 ${minimal ? "py-4" : "py-10"}`}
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
      <EmbedFrame padding={minimal ? 32 : 80}>
      <div className="mx-auto max-w-4xl">
        {!minimal && (
          <div className="mb-8 text-center">
            {tenant.logoUrl && (
              <Image
                src={tenant.logoUrl}
                alt={tenant.name}
                width={200}
                height={48}
                className="mx-auto mb-3 h-12 w-auto max-w-[200px] object-contain sm:h-16"
              />
            )}
            <h1 className={`text-xl font-semibold tracking-tight sm:text-[1.7rem] ${darkMode ? "text-gray-100" : "text-gray-900"}`}>
              {tenant.name}
            </h1>
            <p className={`mt-1 text-sm ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
              Upcoming Events
            </p>
          </div>
        )}

        <TimeZoneProvider zone={zone}>
          <CalendarView
            events={events}
            categories={tenant.categories}
            primaryColor={tenant.primaryColor}
            tenantSlug={slug}
            defaultView={defaultView}
            hideSearch={hideSearch}
            hideCategories={hideCategories}
            hideSubmit={hideSubmit}
            hideDateFilters={hideDateFilters}
            showBadge={showBadge}
            darkMode={darkMode}
            cardStyle={cardStyle}
            showFlyerGallery={showFlyerGallery}
            emptyStateMessage={tenant.emptyStateMessage}
          />
        </TimeZoneProvider>
      </div>
      </EmbedFrame>
    </div>
  );
}
