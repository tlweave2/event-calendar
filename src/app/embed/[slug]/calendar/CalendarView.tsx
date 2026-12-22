"use client";

import Link from "next/link";
import { formatCost } from "@/lib/format";
import { useMemo, useState, type ReactNode } from "react";
import { isToday, isTomorrow } from "date-fns";
import { CalendarDays, ChevronDown, Clock, MapPin, Plus, Search, Ticket, X } from "lucide-react";
import CalendarGrid from "./CalendarGrid";
import EventModal from "./EventModal";
import ImageLightbox from "./ImageLightbox";
import { flyerDownloadHref } from "@/lib/flyer-download";
import FlyerGallery from "./FlyerGallery";
import { dayKey, eventTimeRange, formatEventStart, formatInZone, inZone, isUpcoming } from "@/lib/event-time";
import { DATE_RANGES, groupByDay, inDateRange, type DateRange } from "@/lib/embed-filters";
import { accentFor, textOn, withAlpha, type CardStyle } from "@/lib/embed-styles";
import { useTimeZone } from "@/lib/time-zone-context";

type ViewMode = "list" | "grid";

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

/** Colors shared by the list's pieces, for light and dark mode. */
function palette(darkMode: boolean) {
  return darkMode
    ? {
        title: "text-gray-50",
        body: "text-gray-300",
        muted: "text-gray-400",
        faint: "text-gray-500",
        icon: "text-gray-500",
        card: "border-white/10 bg-gray-800/70",
        cardHover: "hover:border-white/20 hover:bg-gray-800",
        field: "border-white/10 bg-gray-800 text-gray-100 placeholder:text-gray-500",
        track: "bg-white/5",
      }
    : {
        title: "text-gray-900",
        body: "text-gray-700",
        muted: "text-gray-500",
        faint: "text-gray-400",
        icon: "text-gray-400",
        card: "border-gray-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]",
        cardHover: "hover:border-gray-300 hover:shadow-[0_6px_20px_-6px_rgba(16,24,40,0.15)]",
        field: "border-gray-200 bg-white text-gray-900 placeholder:text-gray-400",
        track: "bg-gray-100",
      };
}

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

  // Only offer categories that have upcoming events.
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
  const c = palette(darkMode);

  if (events.length === 0) {
    return (
      <div className={`rounded-2xl border px-6 py-20 text-center ${c.card}`}>
        <CalendarDays className={`mx-auto mb-3 h-8 w-8 ${c.icon}`} aria-hidden="true" />
        <p className={`text-base font-medium ${c.title}`}>{emptyStateMessage || "No upcoming events"}</p>
        {!hideSubmit && (
          <a
            href={`/embed/${tenantSlug}/submit`}
            className="mt-3 inline-block text-sm font-medium underline-offset-4 hover:underline"
            style={{ color: accent }}
          >
            Submit an event
          </a>
        )}
      </div>
    );
  }

  const listKey = `${view}|${filterKey}`;
  const showDateTabs = view === "list" && !hideDateFilters;
  const showCategories = !hideCategories && usedCategories.length > 0;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2.5">
          {!hideSearch && (
            <div className="relative min-w-0 flex-1 basis-56">
              <Search
                aria-hidden="true"
                className={`pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 ${c.icon}`}
              />
              <input
                type="search"
                placeholder="Search events"
                aria-label="Search events"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className={`h-10 w-full rounded-xl border pr-9 pl-10 text-sm outline-none transition-shadow focus:ring-4 [&::-webkit-search-cancel-button]:hidden ${c.field}`}
                style={{ ["--tw-ring-color" as string]: withAlpha(accent, 0.18) }}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  aria-label="Clear search"
                  className={`absolute top-1/2 right-2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full ${darkMode ? "text-gray-400 hover:bg-white/10" : "text-gray-400 hover:bg-gray-100"}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          <div className={`flex gap-2.5 max-sm:w-full ${hideSearch ? "" : "sm:ml-auto"}`}>
          <div
            role="group"
            aria-label="Calendar view"
            className={`relative inline-flex h-10 rounded-xl p-1 text-sm max-sm:flex-1 ${c.track}`}
          >
            <span
              aria-hidden="true"
              className={`absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-lg transition-transform duration-300 ease-out ${darkMode ? "bg-gray-700" : "bg-white shadow-sm"}`}
              style={{ transform: view === "grid" ? "translateX(100%)" : "translateX(0)" }}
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
                  className={`relative z-10 rounded-lg font-medium max-sm:flex-1 sm:w-[4.5rem] transition-colors duration-200 ${
                    active ? c.title : `${c.muted} ${darkMode ? "hover:text-gray-200" : "hover:text-gray-800"}`
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {!hideSubmit && (
            <a
              href={`/embed/${tenantSlug}/submit`}
              className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-medium transition-[filter] hover:brightness-110 max-sm:flex-1"
              style={{ backgroundColor: accent, color: onAccent }}
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Submit event
            </a>
          )}
          </div>
        </div>

        {(showDateTabs || showCategories) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
            {showDateTabs && (
              <div role="group" aria-label="Filter by date" className="-mx-1 flex overflow-x-auto px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {DATE_RANGES.map((r) => {
                  const active = dateRange === r.value;
                  return (
                    <button
                      key={r.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setDateRange(r.value)}
                      className={`relative shrink-0 px-2.5 py-1.5 text-sm whitespace-nowrap transition-colors ${
                        active ? `font-semibold ${c.title}` : `${c.muted} ${darkMode ? "hover:text-gray-200" : "hover:text-gray-800"}`
                      }`}
                    >
                      {r.label}
                      <span
                        aria-hidden="true"
                        className="absolute right-2.5 -bottom-px left-2.5 h-0.5 rounded-full transition-transform duration-200"
                        style={{ backgroundColor: accent, transform: active ? "scaleX(1)" : "scaleX(0)" }}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {showCategories && (
              <CategoryMenu
                categories={usedCategories}
                counts={categoryCounts}
                value={categoryFilter}
                onChange={setCategoryFilter}
                accent={accent}
                darkMode={darkMode}
                alignEnd={showDateTabs}
              />
            )}
          </div>
        )}
      </div>

      {view === "list" && filtersOn ? (
        <div className={`flex items-center gap-3 text-sm ${c.muted}`} aria-live="polite">
          <span>
            {upcomingFiltered.length} event{upcomingFiltered.length !== 1 ? "s" : ""}
          </span>
          <button type="button" onClick={clearFilters} className="font-medium underline-offset-4 hover:underline" style={{ color: accent }}>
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
              className={`mt-4 rounded-2xl border p-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-2 motion-safe:duration-300 ${c.card}`}
            >
              <div className="mb-3 flex items-center justify-between">
                <h3 className={`text-sm font-semibold ${c.title}`}>
                  {formatInZone(selectedDay.date, "EEEE, MMMM d", zone)}
                  <span className={`ml-2 font-normal ${c.muted}`}>
                    {selectedDay.events.length} event{selectedDay.events.length !== 1 ? "s" : ""}
                  </span>
                </h3>
                <button
                  onClick={() => setSelectedDay(null)}
                  aria-label="Close day"
                  className={`flex h-7 w-7 items-center justify-center rounded-full ${darkMode ? "text-gray-400 hover:bg-white/10" : "text-gray-400 hover:bg-gray-100"}`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="space-y-1">
                {selectedDay.events.map((event) => (
                  <button
                    key={event.id}
                    onClick={() => setModalEvent(event)}
                    className={`flex w-full items-center gap-3 rounded-xl p-2 text-left transition-colors ${isUpcoming(event, undefined, zone) ? "" : "opacity-50 "}${darkMode ? "hover:bg-white/5" : "hover:bg-gray-50"}`}
                  >
                    <Thumb event={event} accent={accent} darkMode={darkMode} className="h-12 w-12 rounded-lg" />
                    <div className="min-w-0">
                      <p className={`truncate text-sm font-semibold ${c.title}`}>{event.title}</p>
                      <p className={`truncate text-xs ${c.muted}`}>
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
            <div className={`rounded-2xl border px-6 py-14 text-center ${c.card}`}>
              <CalendarDays className={`mx-auto mb-3 h-7 w-7 ${c.icon}`} aria-hidden="true" />
              <p className={`font-medium ${c.title}`}>
                {filtersOn ? "No events match your filters" : emptyStateMessage || "No upcoming events"}
              </p>
              {filtersOn && (
                <button type="button" onClick={clearFilters} className="mt-2 text-sm font-medium underline-offset-4 hover:underline" style={{ color: accent }}>
                  Show all events
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-8">
              {groups.map((group) => (
                <section key={group.key} aria-label={formatInZone(group.date, "EEEE, MMMM d", zone)}>
                  <DayHeading date={group.date} accent={accent} darkMode={darkMode} />
                  <div
                    className={
                      cardStyle === "poster"
                        ? "grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3"
                        : cardStyle === "compact" || cardStyle === "minimal"
                          ? `overflow-hidden rounded-2xl border ${c.card}`
                          : "space-y-3"
                    }
                  >
                    {group.events.map((event) => {
                      if (cardStyle === "poster") {
                        return (
                          <PosterCard key={event.id} event={event} accent={accent} darkMode={darkMode} onOpen={() => setModalEvent(event)} />
                        );
                      }
                      if (cardStyle === "compact") {
                        return <CompactEventRow key={event.id} event={event} tenantSlug={tenantSlug} darkMode={darkMode} accent={accent} />;
                      }
                      if (cardStyle === "image") {
                        return <ImageEventCard key={event.id} event={event} accent={accent} tenantSlug={tenantSlug} darkMode={darkMode} />;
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
                <div className="text-center">
                  <button
                    type="button"
                    onClick={() => setPaging({ key: filterKey, count: shown + PAGE_SIZE })}
                    className={`rounded-xl border px-5 py-2.5 text-sm font-medium transition-colors ${c.card} ${c.cardHover} ${c.body}`}
                  >
                    Show more events
                    <span className={`ml-1.5 ${c.faint}`}>{upcomingFiltered.length - shown} more</span>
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

      <div className={`flex flex-wrap items-center justify-center gap-x-5 gap-y-1 pt-2 text-xs ${c.faint}`}>
        <Link
          href={`/embed/${tenantSlug}/calendar/feed.ics`}
          className={`inline-flex items-center gap-1.5 ${darkMode ? "hover:text-gray-300" : "hover:text-gray-600"}`}
        >
          <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
          Subscribe to this calendar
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

/** "TODAY  TUESDAY, DEC 22" style label above each day's events. */
function DayHeading({ date, accent, darkMode }: { date: Date; accent: string; darkMode: boolean }) {
  const zone = useTimeZone();
  const opts = inZone(zone);
  const lead = isToday(date, opts) ? "Today" : isTomorrow(date, opts) ? "Tomorrow" : formatInZone(date, "EEEE", zone);
  const relative = lead === "Today" || lead === "Tomorrow";
  return (
    <div className="mb-3 flex items-baseline gap-2">
      <h3
        className={`text-xs font-bold tracking-[0.08em] uppercase ${lead === "Today" ? "" : darkMode ? "text-gray-200" : "text-gray-900"}`}
        style={lead === "Today" ? { color: accent } : undefined}
      >
        {lead}
      </h3>
      <span className={`text-xs font-medium tracking-[0.04em] uppercase ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
        {relative ? formatInZone(date, "EEEE, MMM d", zone) : formatInZone(date, "MMMM d", zone)}
      </span>
    </div>
  );
}

/** A category filter that stays one line: a button that opens the list of categories. */
function CategoryMenu({
  categories,
  counts,
  value,
  onChange,
  accent,
  darkMode,
  alignEnd,
}: {
  categories: Category[];
  counts: Map<string, number>;
  value: string;
  onChange: (id: string) => void;
  accent: string;
  darkMode: boolean;
  alignEnd: boolean;
}) {
  const [open, setOpen] = useState(false);
  const c = palette(darkMode);
  const selected = categories.find((cat) => cat.id === value) ?? null;
  return (
    <div className={`relative flex items-center ${alignEnd ? "sm:ml-auto" : ""}`}>
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-9 items-center gap-2 rounded-xl border px-3 text-sm font-medium transition-colors ${c.field} ${darkMode ? "hover:border-white/20" : "hover:border-gray-300"}`}
      >
        {selected ? (
          <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ backgroundColor: selected.color ?? accent }} />
        ) : null}
        <span className={c.body}>{selected ? selected.name : "All categories"}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${c.icon} ${open ? "rotate-180" : ""}`} aria-hidden="true" />
      </button>
      {selected && (
        <button
          type="button"
          onClick={() => onChange("all")}
          aria-label="Show all categories"
          className={`ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full ${darkMode ? "text-gray-400 hover:bg-white/10" : "text-gray-400 hover:bg-gray-100"}`}
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} aria-hidden="true" />
          <ul
            role="listbox"
            aria-label="Categories"
            className={`absolute top-full z-30 mt-2 max-h-72 w-64 overflow-y-auto rounded-xl border p-1.5 shadow-xl motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:duration-150 ${alignEnd ? "left-0 sm:right-0 sm:left-auto" : "left-0"} ${darkMode ? "border-white/10 bg-gray-800" : "border-gray-200 bg-white"}`}
          >
            {[{ id: "all", name: "All categories", color: null } as Category, ...categories].map((cat) => {
              const active = value === cat.id;
              return (
                <li key={cat.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={active}
                    onClick={() => {
                      onChange(cat.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                      active ? (darkMode ? "bg-white/10" : "bg-gray-100") : darkMode ? "hover:bg-white/5" : "hover:bg-gray-50"
                    } ${c.body}`}
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={
                        cat.id === "all"
                          ? { boxShadow: `inset 0 0 0 1.5px ${darkMode ? "#6b7280" : "#d1d5db"}` }
                          : { backgroundColor: cat.color ?? accent }
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{cat.name}</span>
                    {cat.id !== "all" && <span className={`text-xs ${c.faint}`}>{counts.get(cat.id) ?? 0}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

/** A category label that stays readable whatever color the organizer picked. */
function CategoryPill({ category, darkMode }: { category: Category; darkMode: boolean }) {
  const color = category.color ?? "#9ca3af";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium whitespace-nowrap ${darkMode ? "text-gray-200" : "text-gray-700"}`}
      style={{ backgroundColor: withAlpha(color, darkMode ? 0.22 : 0.14) }}
    >
      <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      {category.name}
    </span>
  );
}

/** The event's flyer, or a soft date tile when it has none. */
function Thumb({
  event,
  accent,
  darkMode,
  className,
}: {
  event: CalendarEvent;
  accent: string;
  darkMode: boolean;
  className: string;
}) {
  const zone = useTimeZone();
  const src = event.thumbnailUrl || event.imageUrl;
  if (src) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        className={`${className} shrink-0 ${event.thumbnailUrl ? "object-contain" : "object-cover"} ${darkMode ? "bg-gray-900" : "bg-gray-50"} ring-1 ring-black/5`}
      />
    );
  }
  return <DateTile date={event.startAt} accent={event.category?.color ?? accent} darkMode={darkMode} zone={zone} className={className} />;
}

function DateTile({
  date,
  accent,
  darkMode,
  zone,
  className,
}: {
  date: Date;
  accent: string;
  darkMode: boolean;
  zone?: string;
  className: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={`${className} flex shrink-0 flex-col items-center justify-center leading-none`}
      style={{ backgroundColor: withAlpha(accent, darkMode ? 0.22 : 0.12) }}
    >
      <span className={`text-[10px] font-bold tracking-wider uppercase ${darkMode ? "text-gray-300" : "text-gray-600"}`}>
        {formatInZone(date, "MMM", zone)}
      </span>
      <span className={`mt-1 text-xl font-bold ${darkMode ? "text-gray-50" : "text-gray-900"}`}>{formatInZone(date, "d", zone)}</span>
    </span>
  );
}

/** Time and place lines with small icons. */
function EventMeta({ event, darkMode, showDate = false }: { event: CalendarEvent; darkMode: boolean; showDate?: boolean }) {
  const zone = useTimeZone();
  const c = palette(darkMode);
  const time = eventTimeRange(event, zone);
  const when = [showDate ? formatInZone(event.startAt, "EEE, MMM d", zone) : null, time || "All day"].filter(Boolean).join(" · ");
  return (
    <div className={`mt-1.5 space-y-1 text-sm ${c.muted}`}>
      <p className="flex items-center gap-1.5">
        <Clock className={`h-3.5 w-3.5 shrink-0 ${c.icon}`} aria-hidden="true" />
        <span className="truncate">{when}</span>
      </p>
      {event.locationName && (
        <p className="flex items-center gap-1.5">
          <MapPin className={`h-3.5 w-3.5 shrink-0 ${c.icon}`} aria-hidden="true" />
          <span className="truncate">{event.locationName}</span>
        </p>
      )}
    </div>
  );
}

function EventTags({ event, darkMode }: { event: CalendarEvent; darkMode: boolean }) {
  const cost = formatCost(event.cost);
  if (!cost && !event.category) return null;
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {event.category && <CategoryPill category={event.category} darkMode={darkMode} />}
      {cost && (
        <span className={`inline-flex items-center gap-1 text-xs font-medium ${darkMode ? "text-gray-300" : "text-gray-600"}`}>
          <Ticket className="h-3.5 w-3.5 opacity-60" aria-hidden="true" />
          {cost}
        </span>
      )}
    </div>
  );
}

function eventHref(event: CalendarEvent, tenantSlug: string): string | undefined {
  return event.id.startsWith("gcal_") ? (event.ticketUrl ?? undefined) : `/embed/${tenantSlug}/event/${event.id}`;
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
  const c = palette(darkMode);
  const src = event.imageUrl || event.thumbnailUrl;
  const tint = event.category?.color ?? accent;
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all duration-200 motion-safe:hover:-translate-y-0.5 ${c.card} ${c.cardHover}`}
    >
      <div className="relative aspect-[4/3] w-full overflow-hidden" style={{ backgroundColor: withAlpha(tint, 0.12) }}>
        {src ? (
          <img
            src={src}
            alt=""
            loading="lazy"
            className="h-full w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.03]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <CalendarDays className="h-10 w-10" style={{ color: withAlpha(tint, 0.7) }} aria-hidden="true" />
          </div>
        )}
        <div className="absolute top-3 left-3 flex min-w-11 flex-col items-center rounded-xl bg-white/95 px-2 py-1.5 leading-none text-gray-900 shadow-sm">
          <span className="text-[10px] font-bold tracking-wider text-gray-500 uppercase">
            {formatInZone(event.startAt, "MMM", zone)}
          </span>
          <span className="mt-0.5 text-lg font-bold">{formatInZone(event.startAt, "d", zone)}</span>
        </div>
      </div>
      <div className="flex flex-1 flex-col p-4">
        <h3 className={`line-clamp-2 text-[15px] leading-snug font-semibold ${c.title}`}>{event.title}</h3>
        <EventMeta event={event} darkMode={darkMode} />
        <div className="mt-auto">
          <EventTags event={event} darkMode={darkMode} />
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
  const c = palette(darkMode);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  return (
    <div
      className={`cursor-pointer overflow-hidden rounded-2xl border transition-all duration-200 ${c.card} ${c.cardHover}`}
      onClick={onToggle}
    >
      <div className="flex gap-4 p-4">
        <DateTile date={event.startAt} accent={accent} darkMode={darkMode} zone={zone} className="h-16 w-14 rounded-xl" />

        <div className="min-w-0 flex-1">
          <h3 className={`text-[15px] leading-snug font-semibold ${c.title}`}>{event.title}</h3>
          <EventMeta event={event} darkMode={darkMode} />
          <EventTags event={event} darkMode={darkMode} />

          {expanded && (
            <div
              className={`mt-4 space-y-3 border-t pt-4 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1 ${darkMode ? "border-white/10" : "border-gray-100"}`}
              onClick={(e) => e.stopPropagation()}
            >
              {(event.thumbnailUrl || event.imageUrl) && (
                <button
                  type="button"
                  className="block cursor-zoom-in overflow-hidden rounded-xl ring-1 ring-black/5"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLightboxOpen(true);
                  }}
                  aria-label="View full flyer"
                >
                  <img
                    src={(event.thumbnailUrl || event.imageUrl)!}
                    alt={event.title}
                    className={`h-28 w-28 ${event.thumbnailUrl ? "object-contain" : "object-cover"} transition-transform hover:scale-105`}
                  />
                </button>
              )}
              {event.description && <p className={`text-sm leading-relaxed ${c.body}`}>{event.description}</p>}
              {event.address && (
                <p className={`flex items-start gap-1.5 text-sm ${c.muted}`}>
                  <MapPin className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${c.icon}`} aria-hidden="true" />
                  {event.address}
                </p>
              )}
              <div className="flex flex-wrap gap-x-4 gap-y-2 pt-1">
                {event.ticketUrl && !event.id.startsWith("gcal_") && (
                  <a
                    href={event.ticketUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm font-semibold underline-offset-4 hover:underline"
                    style={{ color: accent }}
                  >
                    Tickets / Register →
                  </a>
                )}
                {event.id.startsWith("gcal_") ? (
                  event.ticketUrl && (
                    <a
                      href={event.ticketUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sm font-semibold underline-offset-4 hover:underline"
                      style={{ color: accent }}
                      onClick={(e) => e.stopPropagation()}
                    >
                      View in Google Calendar →
                    </a>
                  )
                ) : (
                  <Link
                    href={`/embed/${tenantSlug}/event/${event.id}`}
                    className="text-sm font-semibold underline-offset-4 hover:underline"
                    style={{ color: accent }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    Full details & share →
                  </Link>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {lightboxOpen && event.imageUrl && (
        <ImageLightbox
          src={event.imageUrl}
          alt={event.title}
          onClose={() => setLightboxOpen(false)}
          downloadHref={flyerDownloadHref(tenantSlug, event.id)}
        />
      )}
    </div>
  );
}

function LinkOrDiv({
  href,
  external,
  className,
  children,
}: {
  href?: string;
  external: boolean;
  className: string;
  children: ReactNode;
}) {
  if (!href) return <div className={className}>{children}</div>;
  return (
    <a
      href={href}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      className={className}
    >
      {children}
    </a>
  );
}

function CompactEventRow({
  event,
  tenantSlug,
  darkMode,
  accent,
}: {
  event: CalendarEvent;
  tenantSlug: string;
  darkMode: boolean;
  accent: string;
}) {
  const zone = useTimeZone();
  const c = palette(darkMode);
  const href = eventHref(event, tenantSlug);
  const time = eventTimeRange(event, zone);
  return (
    <LinkOrDiv
      href={href}
      external={event.id.startsWith("gcal_")}
      className={`flex items-center gap-3 border-b px-4 py-3 transition-colors last:border-b-0 ${darkMode ? "border-white/5" : "border-gray-100"} ${
        href ? (darkMode ? "hover:bg-white/5" : "hover:bg-gray-50") : ""
      }`}
    >
      <span className={`w-16 shrink-0 text-xs font-semibold tabular-nums ${c.muted}`}>
        {event.dateOnly ? "All day" : formatInZone(event.startAt, "h:mm a", zone)}
      </span>
      <span aria-hidden="true" className="h-8 w-1 shrink-0 rounded-full" style={{ backgroundColor: event.category?.color ?? accent }} />
      <div className="min-w-0 flex-1">
        <p className={`truncate text-sm font-semibold ${c.title}`}>{event.title}</p>
        {(event.locationName || (event.dateOnly && time)) && (
          <p className={`truncate text-xs ${c.muted}`}>{[event.dateOnly ? time : null, event.locationName].filter(Boolean).join(" · ")}</p>
        )}
      </div>
      {event.category && (
        <span className="hidden sm:inline-flex">
          <CategoryPill category={event.category} darkMode={darkMode} />
        </span>
      )}
    </LinkOrDiv>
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
  const c = palette(darkMode);
  const href = eventHref(event, tenantSlug);
  return (
    <LinkOrDiv
      href={href}
      external={event.id.startsWith("gcal_")}
      className={`group flex gap-4 rounded-2xl border p-3 transition-all duration-200 sm:p-4 ${c.card} ${c.cardHover}`}
    >
      <Thumb event={event} accent={accent} darkMode={darkMode} className="h-20 w-20 rounded-xl sm:h-28 sm:w-28" />
      <div className="min-w-0 flex-1 py-0.5">
        <h3 className={`line-clamp-2 text-[15px] leading-snug font-semibold ${c.title}`}>{event.title}</h3>
        <EventMeta event={event} darkMode={darkMode} showDate />
        <EventTags event={event} darkMode={darkMode} />
      </div>
    </LinkOrDiv>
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
  const c = palette(darkMode);
  const href = eventHref(event, tenantSlug);
  return (
    <LinkOrDiv
      href={href}
      external={event.id.startsWith("gcal_")}
      className={`block border-b px-4 py-3 transition-colors last:border-b-0 ${darkMode ? "border-white/5 hover:bg-white/5" : "border-gray-100 hover:bg-gray-50"}`}
    >
      <p className={`text-sm font-medium ${c.title}`}>{event.title}</p>
      <p className={`mt-0.5 text-xs ${c.muted}`}>
        {[formatEventStart(event, "h:mm a", zone) || "All day", event.locationName].filter(Boolean).join(" · ")}
      </p>
    </LinkOrDiv>
  );
}
