"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  isToday,
  addMonths,
  subMonths,
} from "date-fns";
import { TZDate } from "@date-fns/tz";
import { dayKey, formatInZone, inZone, isUpcoming } from "@/lib/event-time";
import { useIsNarrow } from "@/lib/embed-frame";
import { textOn } from "@/lib/embed-styles";
import { useTimeZone } from "@/lib/time-zone-context";

type Category = { id: string; name: string; color: string | null };

type CalendarEvent = {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date | null;
  dateOnly?: boolean;
  category: Category | null;
  locationName: string | null;
  address: string | null;
  description: string | null;
  cost: string | null;
  ticketUrl: string | null;
  imageUrl: string | null;
  thumbnailUrl?: string | null;
};

export default function CalendarGrid({
  events,
  primaryColor,
  onEventClick,
  onDayClick,
  darkMode = false,
  cardStyle = "modern",
  onMonthChange,
  selectedDayKey = null,
}: {
  events: CalendarEvent[];
  primaryColor: string | null;
  onEventClick: (event: CalendarEvent) => void;
  onDayClick?: (events: CalendarEvent[], date: Date) => void;
  darkMode?: boolean;
  cardStyle?: "modern" | "compact" | "image" | "minimal" | "poster";
  onMonthChange?: (month: Date) => void;
  selectedDayKey?: string | null;
}) {
  const zone = useTimeZone();
  const narrow = useIsNarrow();
  const [current, setCurrent] = useState<Date>(() => (zone ? TZDate.tz(zone) : new Date()));
  const [direction, setDirection] = useState<1 | -1>(1);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const accent = primaryColor ?? "#2563eb";
  // Poster cards use the image style inside the month grid.
  const style = cardStyle === "poster" ? "image" : cardStyle;

  useEffect(() => {
    onMonthChange?.(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goTo = (month: Date, dir: 1 | -1) => {
    setDirection(dir);
    setCurrent(month);
    onMonthChange?.(month);
  };
  const prev = () => goTo(subMonths(current, 1), -1);
  const next = () => goTo(addMonths(current, 1), 1);
  const today = () => {
    const now = zone ? TZDate.tz(zone) : new Date();
    if (isSameMonth(now, current, inZone(zone))) return;
    goTo(now, now > current ? 1 : -1);
  };
  const showingThisMonth = isSameMonth(zone ? TZDate.tz(zone) : new Date(), current, inZone(zone));

  const days = useMemo(() => {
    const opts = inZone(zone);
    const start = startOfWeek(startOfMonth(current, opts), opts);
    const end = endOfWeek(endOfMonth(current, opts), opts);
    return eachDayOfInterval({ start, end }, opts);
  }, [current, zone]);

  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const event of events) {
      const key = dayKey(event.startAt, zone);
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(event);
    }
    return map;
  }, [events, zone]);

  // Events that have already finished are shown faded.
  const pastIds = useMemo(
    () => new Set(events.filter((e) => !isUpcoming(e, undefined, zone)).map((e) => e.id)),
    [events, zone],
  );
  const pastClass = (event: CalendarEvent) => (pastIds.has(event.id) ? " opacity-40" : "");
  const pastTitle = (event: CalendarEvent) =>
    pastIds.has(event.id) ? `${event.title} (ended)` : event.title;

  const plainHeader = style === "minimal";
  const headerBg = style === "compact" ? "#374151" : accent;
  const headerText = textOn(headerBg);
  const navButton = plainHeader
    ? darkMode ? "text-gray-400 hover:bg-gray-800 hover:text-gray-200" : "text-gray-500 hover:bg-gray-100 hover:text-gray-800"
    : "opacity-85 hover:bg-black/10 hover:opacity-100";

  return (
    <div
      className={`overflow-hidden rounded-xl border ${darkMode ? "border-gray-700 bg-gray-900" : "border-gray-200 bg-white"}`}
      onTouchStart={(e) => {
        const t = e.touches[0];
        touchStart.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        touchStart.current = null;
        if (!start) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - start.x;
        const dy = t.clientY - start.y;
        // A clear sideways swipe changes the month.
        if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0) next();
          else prev();
        }
      }}
    >
      <div
        className={`flex items-center gap-2 px-3 py-3 sm:px-5 ${plainHeader ? (darkMode ? "text-gray-200" : "text-gray-800") : ""}`}
        style={plainHeader ? undefined : { backgroundColor: headerBg, color: headerText }}
      >
        <button onClick={prev} className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${navButton}`} aria-label="Previous month">
          <ChevronLeft className="h-5 w-5" />
        </button>
        <h2 aria-live="polite" className="flex-1 text-center text-base font-semibold sm:text-lg">
          {formatInZone(current, "MMMM yyyy", zone)}
        </h2>
        {!showingThisMonth && (
          <button
            onClick={today}
            className={`rounded-full px-3 py-1 text-xs font-medium transition-colors motion-safe:animate-in motion-safe:fade-in ${
              plainHeader
                ? darkMode ? "border border-gray-700 hover:bg-gray-800" : "border border-gray-200 hover:bg-gray-100"
                : "bg-black/10 hover:bg-black/20"
            }`}
          >
            Today
          </button>
        )}
        <button onClick={next} className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${navButton}`} aria-label="Next month">
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>

      <div className={`grid grid-cols-7 border-b ${darkMode ? "border-gray-700" : "border-gray-100"}`}>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <div key={day} className={`py-2 text-center text-xs font-medium ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
            {narrow ? day.charAt(0) : day}
          </div>
        ))}
      </div>

      <div
        key={dayKey(current, zone)}
        className={`grid grid-cols-7 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300 ${direction === 1 ? "motion-safe:slide-in-from-right-4" : "motion-safe:slide-in-from-left-4"}`}
      >
        {days.map((day, index) => {
          const key = dayKey(day, zone);
          const dayEvents = eventsByDay.get(key) ?? [];
          const inMonth = isSameMonth(day, current, inZone(zone));
          const isTodayCell = isToday(day, inZone(zone));
          const selected = selectedDayKey === key;
          const hasEvents = dayEvents.length > 0;
          const clickable = hasEvents && onDayClick;

          return (
            <div
              key={key}
              role={clickable ? "button" : undefined}
              tabIndex={clickable ? 0 : undefined}
              aria-label={clickable ? `${formatInZone(day, "EEEE, MMMM d", zone)}, ${dayEvents.length} event${dayEvents.length !== 1 ? "s" : ""}` : undefined}
              onClick={clickable ? () => onDayClick(dayEvents, day) : undefined}
              onKeyDown={
                clickable
                  ? (e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        onDayClick(dayEvents, day);
                      }
                    }
                  : undefined
              }
              className={`relative min-h-14 border-b border-r p-1 transition-colors sm:min-h-24 sm:p-1.5 ${index % 7 === 6 ? "border-r-0" : ""} ${
                !inMonth
                  ? darkMode ? "bg-gray-800/60" : "bg-gray-50"
                  : darkMode ? "bg-gray-900" : "bg-white"
              } ${clickable ? (darkMode ? "cursor-pointer hover:bg-gray-800" : "cursor-pointer hover:bg-gray-50") : ""}`}
              style={{
                borderColor: darkMode ? "#374151" : "#f3f4f6",
                boxShadow: selected ? `inset 0 0 0 2px ${accent}` : undefined,
              }}
            >
              <div className="mb-1 flex justify-center sm:justify-end">
                <span
                  className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                    isTodayCell ? "" : inMonth ? (darkMode ? "text-gray-200" : "text-gray-700") : "text-gray-400"
                  }`}
                  style={isTodayCell ? { backgroundColor: accent, color: textOn(accent) } : undefined}
                >
                  {formatInZone(day, "d", zone)}
                </span>
              </div>

              {narrow || style === "compact" ? (
                hasEvents && (
                  <div className="flex flex-wrap justify-center gap-1 sm:justify-start">
                    {dayEvents.slice(0, narrow ? 3 : 5).map((event) => (
                      <span
                        key={event.id}
                        onClick={narrow ? undefined : (e) => { e.stopPropagation(); onEventClick(event); }}
                        className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2${pastClass(event)}`}
                        style={{ backgroundColor: event.category?.color ?? accent }}
                        title={pastTitle(event)}
                      />
                    ))}
                    {dayEvents.length > (narrow ? 3 : 5) && (
                      <span className={`text-[10px] leading-none ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
                        +{dayEvents.length - (narrow ? 3 : 5)}
                      </span>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-0.5">
                  {style === "image" ? (
                    <>
                      {dayEvents.slice(0, 2).map((event) => (
                        <button
                          key={event.id}
                          onClick={(e) => { e.stopPropagation(); onEventClick(event); }}
                          className={`flex w-full items-center gap-1 truncate rounded px-0.5 text-left transition-colors ${darkMode ? "hover:bg-gray-700" : "hover:bg-gray-100"}${pastClass(event)}`}
                          title={pastTitle(event)}
                        >
                          {event.thumbnailUrl || event.imageUrl ? (
                            <img
                              src={(event.thumbnailUrl || event.imageUrl)!}
                              alt=""
                              loading="lazy"
                              className={`h-4 w-4 shrink-0 rounded-sm ${event.thumbnailUrl ? "object-contain" : "object-cover"}`}
                            />
                          ) : (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full"
                              style={{ backgroundColor: event.category?.color ?? accent }}
                            />
                          )}
                          <span className={`truncate text-[11px] font-medium ${darkMode ? "text-gray-200" : "text-gray-700"}`}>
                            {event.title}
                          </span>
                        </button>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className={`px-1 text-[11px] font-medium ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                          +{dayEvents.length - 2} more
                        </p>
                      )}
                    </>
                  ) : style === "minimal" ? (
                    <>
                      {dayEvents.slice(0, 2).map((event) => (
                        <button
                          key={event.id}
                          onClick={(e) => { e.stopPropagation(); onEventClick(event); }}
                          className={`w-full truncate text-left text-[11px] ${darkMode ? "text-gray-300 hover:text-white" : "text-gray-600 hover:text-gray-900"}${pastClass(event)}`}
                          title={pastTitle(event)}
                        >
                          {event.title}
                        </button>
                      ))}
                      {dayEvents.length > 2 && (
                        <p className={`text-[11px] ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
                          +{dayEvents.length - 2} more
                        </p>
                      )}
                    </>
                  ) : (
                    <>
                      {dayEvents.slice(0, 3).map((event) => (
                        <button
                          key={event.id}
                          onClick={(e) => { e.stopPropagation(); onEventClick(event); }}
                          className={`w-full truncate rounded px-1.5 py-0.5 text-left text-[11px] font-medium transition-[filter] hover:brightness-110${pastClass(event)}`}
                          title={pastTitle(event)}
                          style={{ backgroundColor: event.category?.color ?? accent, color: textOn(event.category?.color ?? accent) }}
                        >
                          {event.dateOnly ? event.title : `${formatInZone(event.startAt, "h:mma", zone).toLowerCase()} ${event.title}`}
                        </button>
                      ))}
                      {dayEvents.length > 3 && (
                        <p className={`px-1 text-[11px] font-medium ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                          +{dayEvents.length - 3} more
                        </p>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
