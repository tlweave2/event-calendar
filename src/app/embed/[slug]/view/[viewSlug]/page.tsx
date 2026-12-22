import { TimeZoneProvider } from "@/lib/time-zone-context";
import { getTenantTimeZone } from "@/lib/tenant-time-zone";
import { getTenantBySlug } from "@/lib/tenant";
import { hasFeature } from "@/lib/plans";
import { getApprovedEvents } from "@/lib/prisma-tenant";
import { prisma } from "@/lib/prisma";
import { recordPageView } from "@/lib/page-views";
import { notFound } from "next/navigation";
import Image from "next/image";
import EmbedFrame from "@/app/embed/[slug]/calendar/EmbedFrame";
import { CARD_STYLES, type CardStyle } from "@/lib/embed-styles";
import CalendarView from "../../calendar/CalendarView";

export default async function ViewPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; viewSlug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug, viewSlug } = await params;
  const sp = await searchParams;

  const tenant = await getTenantBySlug(slug);
  if (!tenant) notFound();
  const zone = await getTenantTimeZone(tenant);

  const view = await prisma.calendarView.findFirst({
    where: { tenantId: tenant.id, slug: viewSlug },
  });
  if (!view) notFound();

  void recordPageView(tenant.id, "calendar");

  const allEvents = await getApprovedEvents(tenant.id);
  const events = allEvents.filter(
    (e) => e.categoryId && view.categoryIds.includes(e.categoryId)
  );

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

  const viewCategories = tenant.categories.filter((category) =>
    view.categoryIds.includes(category.id)
  );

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
      {fontLink && <link rel="stylesheet" href={fontLink} />}

      <EmbedFrame padding={minimal ? 32 : 80}>
      <div className="mx-auto max-w-4xl">
        {!minimal && (
          <div className="mb-6 text-center">
            {tenant.logoUrl && (
              <Image
                src={tenant.logoUrl}
                alt={tenant.name}
                width={120}
                height={48}
                className="mx-auto mb-3 h-12 w-auto object-contain"
              />
            )}
            <h1
              className={`text-xl font-semibold ${
                darkMode ? "text-gray-100" : "text-gray-900"
              }`}
            >
              {view.name}
            </h1>
            <p
              className={`mt-1 text-sm ${
                darkMode ? "text-gray-400" : "text-gray-500"
              }`}
            >
              {tenant.name}
            </p>
          </div>
        )}

        <TimeZoneProvider zone={zone}>
          <CalendarView
            events={events}
            categories={viewCategories}
            primaryColor={tenant.primaryColor}
            tenantSlug={slug}
            defaultView={defaultView}
            hideSearch={hideSearch}
            hideCategories={hideCategories}
            hideSubmit={hideSubmit}
            hideDateFilters={hideDateFilters}
            showBadge={!hasFeature(tenant.plan, "removeBadge")}
            darkMode={darkMode}
            cardStyle={cardStyle}
            showFlyerGallery={tenant.embedShowFlyerGallery}
          />
        </TimeZoneProvider>
      </div>
      </EmbedFrame>
    </div>
  );
}
