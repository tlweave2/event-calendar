"use client";

import Link from "next/link";
import { formatCost } from "@/lib/format";
import { useMemo, useState } from "react";
import { isToday } from "date-fns";
import { Search, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import CalendarGrid from "./CalendarGrid";
import EventModal from "./EventModal";
import ImageLightbox from "./ImageLightbox";
import { flyerDownloadHref } from "@/lib/flyer-download";
import FlyerGallery from "./FlyerGallery";
import { dayKey, dayLabel, eventTimeRange, formatEventStart, formatInZone, inZone, isUpcoming } from "@/lib/event-time";
import { DATE_RANGES, groupByDay, inDateRange, type DateRange } from "@/lib/embed-filters";
import { useTimeZone } from "@/lib/time-zone-context";

type ViewMode = "list" | "grid";
import { accentFor, textOn, type CardStyle } from "@/lib/embed-styles";

/** How many list events show before "Show more". */
const PAGE_SIZE = 30;

type Category = { id: string; name: string; color: string | null };

type CalendarEvent = {
  id: string;
  title: string;
  description: string | null;
  startAt: Date;
  endAt: Date | null;
  dateOnly?: boolean;
  locationName: string | null;
  address: string | null;
  ticketUrl: string | null;
  cost: string | null;
  imageUrl: string | null;
  /** Small image for calendar and list views; falls back to imageUrl. */
  thumbnailUrl?: string | null;
  category: Category | null;
};

export default function CalendarView({
  events,
  categories,
  primaryColor,
  tenantSlug,
  defaultView = "grid",
  hideSearch = false,
  hideCategories = false,
  hideSubmit = false,
  hideDateFilters = false,
  showBadge = true,
  darkMode = false,
  cardStyle = "modern",
  showFlyerGallery = false,
  emptyStateMessage,
}: {
  events: CalendarEvent[];
  categories: Category[];
  primaryColor: string | null;
  tenantSlug: string;
  defaultView?: "list" | "grid";
  hideSearch?: boolean;
  hideCategories?: boolean;
  hideSubmit?: boolean;
  hideDateFilters?: boolean;
  showBadge?: boolean;
  darkMode?: boolean;
  cardStyle?: CardStyle;
  showFlyerGallery?: boolean;
  emptyStateMessage?: string | null;
}) {
  const zone = useTimeZone();
  const [view, setView] = useState<ViewMode>(defaultView);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [dateRange, setDateRange] = useState<DateRange>("all");
  // How many list events show, counted afresh whenever the filters change.
  const filterKey = `${search}|${categoryFilter}|${dateRange}`;
  const [paging, setPaging] = useState({ key: filterKey, count: PAGE_SIZE });
  const shown = paging.key === filterKey ? paging.count : PAGE_SIZE;
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [modalEvent, setModalEvent] = useState<CalendarEvent | null>(null);
  const [displayedMonth, setDisplayedMonth] = useState(new Date());
  const [selectedDay, setSelectedDay] = useState<{ date: Date; events: CalendarEvent[] } | null>(null);
  // "Now" is read once, so the quick date filters stay put while the page is open.
  const [now] = useState(() => new Date());

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return events.filter((e) => {
      const matchesSearch =
        !q ||
        e.title.toLowerCase().includes(q) ||
        e.description?.toLowerCase().includes(q) ||
        e.locationName?.toLowerCase().includes(q) ||
        e.category?.name.toLowerCase().includes(q);

      const matchesCategory =
        categoryFilter === "all" || e.category?.id === categoryFilter;

      return matchesSearch && matchesCategory;
    });
  }, [events, search, categoryFilter]);

  // The list and flyer gallery only show events that haven't finished. The
  // month grid keeps past events (faded) so earlier days don't look empty.
  const upcomingEvents = useMemo(() => events.filter((e) => isUpcoming(e, undefined, zone)), [events, zone]);
  const upcomingFiltered = useMemo(
    () =>
      filtered.filter(
        (e) => isUpcoming(e, undefined, zone) && (dateRange === "all" || inDateRange(e, dateRange, now, zone)),
      ),
    [filtered, zone, dateRange, now],
  );

  // Only offer categories that have upcoming events, with how many each has.
  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const e of upcomingEvents) {
      if (e.category) counts.set(e.category.id, (counts.get(e.category.id) ?? 0) + 1);
    }
    return counts;
  }, [upcomingEvents]);
  const usedCategories = categories.filter((c) => categoryCounts.has(c.id) || c.id === categoryFilter);

  const visible = upcomingFiltered.slice(0, shown);
  const groups = useMemo(() => groupByDay(visible, now, zone), [visible, now, zone]);
  const filtersOn = Boolean(search.trim()) || categoryFilter !== "all" || dateRange !== "all";
  const clearFilters = () => {
    setSearch("");
    setCategoryFilter("all");
    setDateRange("all");
  };

  const accent = accentFor(primaryColor ?? "#2563eb", darkMode);
  const onAccent = textOn(accent);
  const muted = darkMode ? "text-gray-400" : "text-gray-500";

  if (events.length === 0) {
    return (
      <div className={`py-20 text-center ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
        <p className="text-lg">{emptyStateMessage || "No upcoming events"}</p>
        {!hideSubmit && (
          <a
            href={`/embed/${tenantSlug}/submit`}
            className="mt-4 inline-block text-sm underline"
            style={{ color: accent }}
          >
            Submit an event
          </a>
        )}
      </div>
    );
  }

  const listKey = `${view}|${filterKey}`;

  return (
    <div className="space-y-5">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {!hideSearch && (
            <div className="relative min-w-0 flex-1 basis-56 sm:max-w-xs">
              <Search
                aria-hidden="true"
                className={`pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 ${darkMode ? "text-gray-500" : "text-gray-400"}`}
              />
              <input
                type="search"
                placeholder="Search events"
                aria-label="Search events"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`h-10 w-full rounded-full border pr-9 pl-9 text-sm outline-none transition-shadow focus:ring-2 [&::-webkit-search-cancel-button]:hidden ${
                  darkMode
                    ? "border-gray-700 bg-gray-800 text-gray-100 placeholder:text-gray-500"
                    : "border-gray-200 bg-white text-gray-900 placeholder:text-gray-400"
                }`}
                style={{ ["--tw-ring-color" as string]: `${accent}55` }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className={`absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full ${darkMode ? "text-gray-400 hover:bg-gray-700" : "text-gray-400 hover:bg-gray-100"}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {!hideSubmit && (
            <a
              href={`/embed/${tenantSlug}/submit`}
              className="inline-flex h-10 items-center rounded-full border px-4 text-sm font-medium transition-colors hover:opacity-80"
              style={{ color: accent, borderColor: `${accent}66` }}
            >
              + Submit an event
            </a>
          )}

          <div
            role="group"
            aria-label="Calendar view"
            className={`relative ml-auto inline-flex h-10 rounded-full p-1 text-sm ${darkMode ? "bg-gray-800" : "bg-gray-100"}`}
          >
            <span
              aria-hidden="true"
              className="absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full shadow-sm transition-transform duration-300 ease-out"
              style={{ backgroundColor: accent, transform: view === "grid" ? "translateX(100%)" : "translateX(0)" }}
            />
            {([
              { value: "list", label: "List" },
              { value: "grid", label: "Month" },
            ] as const).map((opt) => {
              const active = view === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setView(opt.value);
                    setSelectedDay(null);
                  }}
                  className={`relative z-10 w-20 rounded-full font-medium transition-colors duration-300 ${
                    active ? "" : darkMode ? "text-gray-300 hover:text-white" : "text-gray-600 hover:text-gray-900"
                  }`}
                  style={active ? { color: onAccent } : undefined}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {view === "list" && !hideDateFilters && (
          <ChipRow label="Filter by date">
            {DATE_RANGES.map((r) => (
              <Chip
                key={r.value}
                active={dateRange === r.value}
                onClick={() => setDateRange(r.value)}
                accent={accent}
                darkMode={darkMode}
              >
                {r.label}
              </Chip>
            ))}
          </ChipRow>
        )}

        {!hideCategories && usedCategories.length > 0 && (
          <ChipRow label="Filter by category">
            <Chip active={categoryFilter === "all"} onClick={() => setCategoryFilter("all")} accent={accent} darkMode={darkMode}>
              All categories
            </Chip>
            {usedCategories.map((cat) => (
              <Chip
                key={cat.id}
                active={categoryFilter === cat.id}
                onClick={() => setCategoryFilter(categoryFilter === cat.id ? "all" : cat.id)}
                accent={accent}
                darkMode={darkMode}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 shrink-0 rounded-full ring-1 ring-white/40"
                  style={{ backgroundColor: cat.color ?? accent }}
                />
                {cat.name}
                <span className="opacity-60">{categoryCounts.get(cat.id) ?? 0}</span>
              </Chip>
            ))}
          </ChipRow>
        )}
      </div>

      {view === "list" && filtersOn ? (
        <div className={`flex items-center gap-3 text-sm ${muted}`} aria-live="polite">
          <span>
            {upcomingFiltered.length} event{upcomingFiltered.length !== 1 ? "s" : ""}
          </span>
          <button type="button" onClick={clearFilters} className="font-medium underline" style={{ color: accent }}>
            Clear filters
          </button>
        </div>
      ) : null}

      {view === "grid" ? (
        <div key="grid" className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
          <CalendarGrid
            events={filtered}
            primaryColor={accent}
            darkMode={darkMode}
            selectedDayKey={selectedDay ? dayKey(selectedDay.date, zone) : null}
            onEventClick={(event) => setModalEvent(event)}
            onDayClick={(dayEvents, date) => {
              if (dayEvents.length === 1) {
                setModalEvent(dayEvents[0]);
                return;
              }
              setSelectedDay((prev) =>
                prev && dayKey(prev.date, zone) === dayKey(date, zone)
                  ? null
                  : { date, events: dayEvents }
              );
            }}
            cardStyle={cardStyle}
            onMonthChange={(m) => { setDisplayedMonth(m); setSelectedDay(null); }}
          />

          {selectedDay && (
            <div
              key={dayKey(selectedDay.date, zone)}
              className={`mt-4 rounded-xl border p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-300 ${darkMode ? "border-gray-700 bg-gray-800" : "border-gray-200 bg-white"}`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className={`text-sm font-semibold ${darkMode ? "text-gray-100" : "text-gray-900"}`}>
                  {formatInZone(selectedDay.date, "EEEE, MMMM d", zone)}
                  <span className={`ml-2 font-normal ${muted}`}>
                    {selectedDay.events.length} event{selectedDay.events.length !== 1 ? "s" : ""}
                  </span>
                </h3>
                <button
                  onClick={() => setSelectedDay(null)}
                  aria-label="Close day"
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${darkMode ? "text-gray-400 hover:bg-gray-700" : "text-gray-400 hover:bg-gray-100"}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-2">
                {selectedDay.events.map((event) => (
                  <button
                    key={event.id}
                    onClick={() => setModalEvent(event)}
                    className={`flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors ${isUpcoming(event, undefined, zone) ? "" : "opacity-50 "}${darkMode ? "border-gray-700 bg-gray-900 hover:bg-gray-700" : "border-gray-100 bg-gray-50 hover:bg-gray-100"}`}
                  >
                    <EventThumb event={event} darkMode={darkMode} size="h-11 w-11" />
                    <div className="min-w-0">
                      <p className={`truncate text-sm font-medium ${darkMode ? "text-gray-100" : "text-gray-900"}`}>{event.title}</p>
                      <p className={`truncate text-xs ${muted}`}>
                        {[eventTimeRange(event, zone) || "All day", event.locationName].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div key={listKey} className="motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1 motion-safe:duration-300">
          {upcomingFiltered.length === 0 ? (
            <div className={`py-12 text-center ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
              <p>
                {filtersOn ? "No events match your filters." : emptyStateMessage || "No upcoming events"}
              </p>
              {filtersOn && (
                <button type="button" onClick={clearFilters} className="mt-3 text-sm font-medium underline" style={{ color: accent }}>
                  Show all events
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {groups.map((group) => (
                <section key={group.key} aria-label={dayLabel(group.date, zone)}>
                  <div className="mb-2 flex items-baseline gap-2">
                    <h3 className={`text-sm font-semibold ${darkMode ? "text-gray-100" : "text-gray-900"}`}>
                      {dayLabel(group.date, zone)}
                    </h3>
                    {(dayLabel(group.date, zone) === "Today" || dayLabel(group.date, zone) === "Tomorrow") && (
                      <span className={`text-xs ${muted}`}>{formatInZone(group.date, "EEEE, MMM d", zone)}</span>
                    )}
                    <span className="h-px flex-1 self-center" style={{ backgroundColor: darkMode ? "#374151" : "#e5e7eb" }} />
                  </div>
                  <div
                    className={
                      cardStyle === "poster"
                        ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        : cardStyle === "compact" || cardStyle === "minimal"
                          ? ""
                          : "space-y-3"
                    }
                  >
                    {group.events.map((event) => {
                      if (cardStyle === "poster") {
                        return (
                          <PosterCard
                            key={event.id}
                            event={event}
                            accent={accent}
                            darkMode={darkMode}
                            onOpen={() => setModalEvent(event)}
                          />
                        );
                      }
                      if (cardStyle === "compact") {
                        return (
                          <CompactEventRow key={event.id} event={event} accent={accent} tenantSlug={tenantSlug} darkMode={darkMode} />
                        );
                      }
                      if (cardStyle === "image") {
                        return (
                          <ImageEventCard key={event.id} event={event} accent={accent} tenantSlug={tenantSlug} darkMode={darkMode} />
                        );
                      }
                      if (cardStyle === "minimal") {
                        return <MinimalEventRow key={event.id} event={event} tenantSlug={tenantSlug} darkMode={darkMode} />;
                      }
                      return (
                        <EventCard
                          key={event.id}
                          event={event}
                          expanded={expandedId === event.id}
                          onToggle={() => setExpandedId(expandedId === event.id ? null : event.id)}
                          accent={accent}
                          tenantSlug={tenantSlug}
                          darkMode={darkMode}
                        />
                      );
                    })}
                  </div>
                </section>
              ))}

              {upcomingFiltered.length > shown && (
                <div className="pt-2 text-center">
                  <button
                    type="button"
                    onClick={() => setPaging({ key: filterKey, count: shown + PAGE_SIZE })}
                    className={`rounded-full border px-5 py-2 text-sm font-medium transition-colors ${darkMode ? "border-gray-700 bg-gray-800 text-gray-200 hover:bg-gray-700" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50"}`}
                  >
                    Show more events
                    <span className={`ml-1.5 ${muted}`}>({upcomingFiltered.length - shown} more)</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {modalEvent && (
        <EventModal
          event={modalEvent}
          onClose={() => setModalEvent(null)}
          primaryColor={accent}
          tenantSlug={tenantSlug}
          darkMode={darkMode}
        />
      )}

      {showFlyerGallery && (
        <FlyerGallery
          events={upcomingEvents}
          currentMonth={displayedMonth}
          tenantSlug={tenantSlug}
          darkMode={darkMode}
        />
      )}

      <div
        className={`flex flex-wrap items-center justify-center gap-x-4 gap-y-1 border-t pt-4 text-xs ${darkMode ? "border-gray-800 text-gray-500" : "border-gray-200 text-gray-400"}`}
      >
        <Link
          href={`/embed/${tenantSlug}/calendar/feed.ics`}
          className={`underline ${darkMode ? "hover:text-gray-300" : "hover:text-gray-600"}`}
        >
          Subscribe to calendar (.ics)
        </Link>
        {showBadge && (
          <a
            href="https://eventful.app"
            target="_blank"
            rel="noopener noreferrer"
            className={darkMode ? "hover:text-gray-300" : "hover:text-gray-600"}
          >
            Powered by Eventful
          </a>
        )}
      </div>
    </div>
  );
}

function ChipRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      style={{ maskImage: "linear-gradient(to right, black calc(100% - 32px), transparent)" }}
    >
      {children}
    </div>
  );
}

function Chip({
  active,
  onClick,
  accent,
  darkMode,
  children,
}: {
  active: boolean;
  onClick: () => void;
  accent: string;
  darkMode: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium whitespace-nowrap transition-all duration-200 motion-safe:active:scale-95 ${
        active
          ? "border-transparent shadow-sm"
          : darkMode
            ? "border-gray-700 bg-gray-800 text-gray-300 hover:border-gray-500"
            : "border-gray-200 bg-white text-gray-700 hover:border-gray-300 hover:bg-gray-50"
      }`}
      style={active ? { backgroundColor: accent, color: textOn(accent) } : undefined}
    >
      {children}
    </button>
  );
}

/** A category label that stays readable whatever color the organizer picked. */
function CategoryPill({ category, darkMode }: { category: Category; darkMode: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ${
        darkMode ? "bg-gray-700/70 text-gray-200" : "bg-gray-100 text-gray-700"
      }`}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: category.color ?? "#9ca3af" }} />
      {category.name}
    </span>
  );
}

function EventThumb({ event, darkMode, size }: { event: CalendarEvent; darkMode: boolean; size: string }) {
  const src = event.thumbnailUrl || event.imageUrl;
  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={`${size} shrink-0 rounded-md ${event.thumbnailUrl ? "object-contain" : "object-cover"} ${darkMode ? "bg-gray-800" : "bg-white"}`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${size} flex shrink-0 items-center justify-center rounded-md text-sm font-semibold`}
      style={{ backgroundColor: event.category?.color ?? "#9ca3af", color: textOn(event.category?.color ?? "#9ca3af") }}
    >
      {event.title.charAt(0)}
    </span>
  );
}

function PosterCard({
  event,
  accent,
  darkMode,
  onOpen,
}: {
  event: CalendarEvent;
  accent: string;
  darkMode: boolean;
  onOpen: () => void;
}) {
  const zone = useTimeZone();
  const src = event.imageUrl || event.thumbnailUrl;
  const time = eventTimeRange(event, zone);
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 motion-safe:hover:-translate-y-0.5 hover:shadow-lg ${
        darkMode ? "border-gray-700 bg-gray-800" : "border-gray-200 bg-white"
      }`}
    >
      <div className={`relative aspect-[4/3] w-full overflow-hidden ${darkMode ? "bg-gray-900" : "bg-gray-100"}`}>
        {src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-105"
          />
        ) : (
          <div
            className="flex h-full w-full items-center justify-center text-4xl font-bold text-white/90"
            style={{ background: `linear-gradient(135deg, ${event.category?.color ?? accent}, ${accent})` }}
          >
            {event.title.charAt(0)}
          </div>
        )}
        <div className="absolute top-3 left-3 rounded-lg bg-white/95 px-2.5 py-1 text-center leading-tight text-gray-900 shadow-sm">
          <div className="text-[10px] font-semibold uppercase" style={{ color: accent }}>
            {formatInZone(event.startAt, "MMM", zone)}
          </div>
          <div className="text-lg font-bold">{formatInZone(event.startAt, "d", zone)}</div>
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className={`line-clamp-2 font-semibold ${darkMode ? "text-gray-100" : "text-gray-900"}`}>{event.title}</h3>
        <p className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
          {[formatInZone(event.startAt, "EEE", zone), time].filter(Boolean).join(" · ")}
        </p>
        {event.locationName && (
          <p className={`truncate text-sm ${darkMode ? "text-gray-400" : "text-gray-500"}`}>{event.locationName}</p>
        )}
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
          {formatCost(event.cost) && (
            <span className={`text-xs font-medium ${darkMode ? "text-gray-300" : "text-gray-600"}`}>{formatCost(event.cost)}</span>
          )}
          {event.category && <CategoryPill category={event.category} darkMode={darkMode} />}
        </div>
      </div>
    </button>
  );
}

function EventCard({
  event,
  expanded,
  onToggle,
  accent,
  tenantSlug,
  darkMode,
}: {
  event: CalendarEvent;
  expanded: boolean;
  onToggle: () => void;
  accent: string;
  tenantSlug: string;
  darkMode: boolean;
}) {
  const zone = useTimeZone();
  const isHappeningToday = isToday(new Date(event.startAt), inZone(zone));
  const [lightboxOpen, setLightboxOpen] = useState(false);

  return (
    <Card
      className={`cursor-pointer overflow-hidden transition-shadow hover:shadow-md ${darkMode ? "border-gray-700 bg-gray-800" : ""}`}
      onClick={onToggle}
    >
      <CardContent className="p-0">
        <div className="flex">
          <div
            className="flex w-20 shrink-0 flex-col items-center justify-center py-4"
            style={{ backgroundColor: accent, color: textOn(accent) }}
          >
            <span className="text-xs font-medium uppercase opacity-80">
              {formatInZone(event.startAt, "MMM", zone)}
            </span>
            <span className="text-2xl font-bold leading-none">
              {formatInZone(event.startAt, "d", zone)}
            </span>
            <span className="text-xs opacity-80">
              {formatInZone(event.startAt, "EEE", zone)}
            </span>
          </div>

          <div className="min-w-0 flex-1 px-4 py-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className={`truncate font-medium ${darkMode ? "text-gray-100" : "text-gray-900"}`}>{event.title}</h3>
                  {isHappeningToday && (
                    <Badge className="bg-green-100 text-xs text-green-700">
                      Today
                    </Badge>
                  )}
                  {event.category && <CategoryPill category={event.category} darkMode={darkMode} />}
                </div>
                <p className={`mt-0.5 text-sm ${darkMode ? "text-gray-300" : "text-gray-500"}`}>
                  {[eventTimeRange(event, zone), event.locationName].filter(Boolean).join(" · ")}
                </p>
                {formatCost(event.cost) && (
                  <p className={`mt-0.5 text-xs ${darkMode ? "text-gray-400" : "text-gray-400"}`}>{formatCost(event.cost)}</p>
                )}
              </div>
            </div>

            {expanded && (
              <div
                className="mt-3 space-y-2 border-t pt-3"
                onClick={(e) => e.stopPropagation()}
              >
                {(event.thumbnailUrl || event.imageUrl) && (
                  <div>
                    <div
                      className="inline-block cursor-zoom-in overflow-hidden rounded-md border"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxOpen(true);
                      }}
                    >
                      <img
                        src={(event.thumbnailUrl || event.imageUrl)!}
                        alt={event.title}
                        className={`h-24 w-24 ${event.thumbnailUrl ? "object-contain" : "object-cover"} transition-transform hover:scale-105`}
                      />
                    </div>
                    {event.imageUrl && <p className="text-xs text-gray-400">Click to view full flyer</p>}
                  </div>
                )}
                {event.description && (
                  <p className={`text-sm ${darkMode ? "text-gray-300" : "text-gray-600"}`}>{event.description}</p>
                )}
                {event.address && (
                  <p className={`text-sm ${darkMode ? "text-gray-400" : "text-gray-500"}`}>{`Location: ${event.address}`}</p>
                )}
                {event.ticketUrl && !event.id.startsWith("gcal_") && (
                  <a
                    href={event.ticketUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-block text-sm font-medium underline"
                    style={{ color: accent }}
                  >
                    Tickets / Register {">"}
                  </a>
                )}
                {event.id.startsWith("gcal_") ? (
                  event.ticketUrl && (
                    <a
                      href={event.ticketUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2 inline-block text-sm font-medium underline"
                      style={{ color: accent }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      View in Google Calendar →
                    </a>
                  )
                ) : (
                  <Link
                    href={`/embed/${tenantSlug}/event/${event.id}`}
                    className="mt-2 inline-block text-sm font-medium underline"
                    style={{ color: accent }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    View full details & share →
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </CardContent>

      {lightboxOpen && event.imageUrl && (
        <ImageLightbox
          src={event.imageUrl}
          alt={event.title}
          onClose={() => setLightboxOpen(false)}
          downloadHref={flyerDownloadHref(tenantSlug, event.id)}
        />
      )}
    </Card>
  );
}

function CompactEventRow({
  event,
  accent,
  tenantSlug,
  darkMode,
}: {
  event: CalendarEvent;
  accent: string;
  tenantSlug: string;
  darkMode: boolean;
}) {
  const zone = useTimeZone();
  const href = event.id.startsWith("gcal_") ? (event.ticketUrl ?? undefined) : `/embed/${tenantSlug}/event/${event.id}`;
  const Tag = href ? "a" : "div";
  return (
    <Tag
      href={href}
      target={event.id.startsWith("gcal_") ? "_blank" : undefined}
      rel={event.id.startsWith("gcal_") ? "noopener noreferrer" : undefined}
      className={`flex items-center justify-between gap-3 rounded-md px-3 py-2 transition-colors ${
        href ? (darkMode ? "hover:bg-gray-800" : "hover:bg-gray-50") : ""
      }`}
      style={{ borderBottom: `1px solid ${darkMode ? "#374151" : "#f3f4f6"}` }}
    >
      <div className="flex min-w-0 items-center gap-2">
        {event.category?.color && (
          <span
            className="inline-block h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: event.category.color }}
          />
        )}
        <span className={`truncate text-sm font-medium ${darkMode ? "text-gray-100" : "text-gray-900"}`}>
          {event.title}
        </span>
        {event.locationName && (
          <span className={`hidden truncate text-xs sm:inline ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
            · {event.locationName}
          </span>
        )}
      </div>
      <span className={`shrink-0 text-xs ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
        {formatEventStart(event, "MMM d, h:mm a", zone)}
      </span>
    </Tag>
  );
}

function ImageEventCard({
  event,
  accent,
  tenantSlug,
  darkMode,
}: {
  event: CalendarEvent;
  accent: string;
  tenantSlug: string;
  darkMode: boolean;
}) {
  const zone = useTimeZone();
  const href = event.id.startsWith("gcal_") ? (event.ticketUrl ?? undefined) : `/embed/${tenantSlug}/event/${event.id}`;
  return (
    <a
      href={href}
      target={event.id.startsWith("gcal_") ? "_blank" : undefined}
      rel={event.id.startsWith("gcal_") ? "noopener noreferrer" : undefined}
      className={`flex gap-3 rounded-lg border p-3 transition-shadow hover:shadow-md ${
        darkMode ? "border-gray-700 bg-gray-800" : "bg-white"
      }`}
    >
      {event.thumbnailUrl || event.imageUrl ? (
        <img
          src={(event.thumbnailUrl || event.imageUrl)!}
          alt={event.title}
          className={`h-20 w-20 shrink-0 rounded-lg ${event.thumbnailUrl ? "object-contain" : "object-cover"}`}
        />
      ) : (
        <div
          className={`flex h-20 w-20 shrink-0 items-center justify-center rounded-lg text-2xl ${
            darkMode ? "bg-gray-700 text-gray-500" : "bg-gray-100 text-gray-300"
          }`}
        >
          {event.title.charAt(0)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <h3 className={`truncate text-sm font-medium ${darkMode ? "text-gray-100" : "text-gray-900"}`}>
          {event.title}
        </h3>
        <p className={`mt-0.5 text-xs ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
          {formatEventStart(event, "MMM d", zone)}
          {eventTimeRange(event, zone) && ` · ${eventTimeRange(event, zone)}`}
        </p>
        {event.locationName && (
          <p className={`text-xs ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
            {event.locationName}
          </p>
        )}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          {formatCost(event.cost) && (
            <span className={`text-xs ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
              {formatCost(event.cost)}
            </span>
          )}
          {event.category && <CategoryPill category={event.category} darkMode={darkMode} />}
        </div>
      </div>
    </a>
  );
}

function MinimalEventRow({
  event,
  tenantSlug,
  darkMode,
}: {
  event: CalendarEvent;
  tenantSlug: string;
  darkMode: boolean;
}) {
  const zone = useTimeZone();
  const href = event.id.startsWith("gcal_") ? (event.ticketUrl ?? undefined) : `/embed/${tenantSlug}/event/${event.id}`;
  return (
    <a
      href={href}
      target={event.id.startsWith("gcal_") ? "_blank" : undefined}
      rel={event.id.startsWith("gcal_") ? "noopener noreferrer" : undefined}
      className={`block py-2 ${darkMode ? "hover:text-gray-200" : "hover:text-gray-700"}`}
      style={{ borderBottom: `1px solid ${darkMode ? "#1f2937" : "#f3f4f6"}` }}
    >
      <p className={`text-xs ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
        {formatEventStart(event, "EEEE, MMMM d · h:mm a", zone)}
      </p>
      <p className={`text-sm ${darkMode ? "text-gray-200" : "text-gray-800"}`}>
        {event.title}
        {event.locationName && (
          <span className={darkMode ? "text-gray-500" : "text-gray-400"}>
            {" "}- {event.locationName}
          </span>
        )}
      </p>
    </a>
  );
}