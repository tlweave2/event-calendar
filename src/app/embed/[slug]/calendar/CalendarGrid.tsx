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
import { textOn, withAlpha } from "@/lib/embed-styles";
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
  const nowInZone = () => (zone ? TZDate.tz(zone) : new Date());
  const showingThisMonth = isSameMonth(nowInZone(), current, inZone(zone));
  const today = () => {
    const now = nowInZone();
    if (isSameMonth(now, current, inZone(zone))) return;
    goTo(now, now > current ? 1 : -1);
  };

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
  const pastClass = (event: CalendarEvent) => (pastIds.has(event.id) ? " opacity-45" : "");
  const pastTitle = (event: CalendarEvent) =>
    pastIds.has(event.id) ? `${event.title} (ended)` : event.title;

  const line = darkMode ? "#ffffff14" : "#eef0f3";
  const navButton = `flex h-9 w-9 items-center justify-center rounded-full border transition-colors ${
    darkMode ? "border-white/10 text-gray-300 hover:bg-white/10" : "border-gray-200 text-gray-600 hover:bg-gray-50"
  }`;
  const maxShown = style === "image" || style === "minimal" ? 2 : 3;

  const pill = (event: CalendarEvent) => {
    const color = event.category?.color ?? accent;
    if (style === "minimal") {
      return (
        <button
          key={event.id}
          onClick={(e) => { e.stopPropagation(); onEventClick(event); }}
          className={`block w-full truncate text-left text-[11px] leading-5 ${darkMode ? "text-gray-300 hover:text-white" : "text-gray-600 hover:text-gray-900"}${pastClass(event)}`}
          title={pastTitle(event)}
        >
          {event.title}
        </button>
      );
    }
    return (
      <button
        key={event.id}
        onClick={(e) => { e.stopPropagation(); onEventClick(event); }}
        className={`flex w-full items-center gap-1.5 truncate rounded-md py-0.5 pr-1.5 pl-1 text-left text-[11px] leading-4 font-medium transition-[filter] hover:brightness-95 ${darkMode ? "text-gray-100" : "text-gray-800"}${pastClass(event)}`}
        title={pastTitle(event)}
        style={{ backgroundColor: withAlpha(color, darkMode ? 0.24 : 0.13) }}
      >
        {style === "image" && (event.thumbnailUrl || event.imageUrl) ? (
          <img
            src={(event.thumbnailUrl || event.imageUrl)!}
            alt=""
            loading="lazy"
            className={`h-4 w-4 shrink-0 rounded-[4px] ${event.thumbnailUrl ? "object-contain" : "object-cover"}`}
          />
        ) : (
          <span aria-hidden="true" className="h-3 w-[3px] shrink-0 rounded-full" style={{ backgroundColor: color }} />
        )}
        {!event.dateOnly && style !== "image" && (
          <span className={`shrink-0 font-normal ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
            {formatInZone(event.startAt, "h:mma", zone).toLowerCase().replace(":00", "")}
          </span>
        )}
        <span className="truncate">{event.title}</span>
      </button>
    );
  };

  return (
    <div
      className={`overflow-hidden rounded-2xl border ${darkMode ? "border-white/10 bg-gray-900" : "border-gray-200/80 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.04)]"}`}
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
      <div className="flex items-center gap-2 px-4 pt-4 pb-3 sm:px-5">
        <h2 aria-live="polite" className={`flex-1 text-lg font-semibold tracking-tight sm:text-xl ${darkMode ? "text-gray-50" : "text-gray-900"}`}>
          {formatInZone(current, "MMMM", zone)}{" "}
          <span className={`font-normal ${darkMode ? "text-gray-500" : "text-gray-400"}`}>{formatInZone(current, "yyyy", zone)}</span>
        </h2>
        {!showingThisMonth && (
          <button
            onClick={today}
            className={`h-9 rounded-full border px-3.5 text-xs font-semibold transition-colors motion-safe:animate-in motion-safe:fade-in ${
              darkMode ? "border-white/10 text-gray-200 hover:bg-white/10" : "border-gray-200 text-gray-700 hover:bg-gray-50"
            }`}
          >
            Today
          </button>
        )}
        <button onClick={prev} className={navButton} aria-label="Previous month">
          <ChevronLeft className="h-4 w-4" />
        </button>
        <button onClick={next} className={navButton} aria-label="Next month">
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-7 border-b" style={{ borderColor: line }}>
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((day) => (
          <div
            key={day}
            className={`pb-2 text-center text-[11px] font-semibold tracking-[0.08em] uppercase sm:text-left sm:pl-2.5 ${darkMode ? "text-gray-500" : "text-gray-400"}`}
          >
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
          const lastRow = index >= days.length - 7;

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
              className={`relative min-h-14 p-1 transition-colors sm:min-h-[6.5rem] sm:p-1.5 ${
                clickable ? (darkMode ? "cursor-pointer hover:bg-white/[0.03]" : "cursor-pointer hover:bg-gray-50/80") : ""
              } ${!inMonth ? (darkMode ? "bg-black/20" : "bg-gray-50/60") : ""}`}
              style={{
                borderRight: index % 7 === 6 ? undefined : `1px solid ${line}`,
                borderBottom: lastRow ? undefined : `1px solid ${line}`,
                boxShadow: selected ? `inset 0 0 0 2px ${accent}` : undefined,
              }}
            >
              <div className="mb-1 flex justify-center sm:justify-start">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-[13px] ${
                    isTodayCell
                      ? "font-bold"
                      : inMonth
                        ? darkMode ? "font-medium text-gray-200" : "font-medium text-gray-700"
                        : darkMode ? "text-gray-600" : "text-gray-300"
                  }`}
                  style={isTodayCell ? { backgroundColor: accent, color: textOn(accent) } : undefined}
                >
                  {formatInZone(day, "d", zone)}
                </span>
              </div>

              {narrow || style === "compact" ? (
                hasEvents && (
                  <div className="flex flex-wrap justify-center gap-1 sm:justify-start sm:px-1">
                    {dayEvents.slice(0, narrow ? 3 : 6).map((event) => (
                      <span
                        key={event.id}
                        onClick={narrow ? undefined : (e) => { e.stopPropagation(); onEventClick(event); }}
                        className={`h-1.5 w-1.5 rounded-full sm:h-2 sm:w-2${pastClass(event)}`}
                        style={{ backgroundColor: event.category?.color ?? accent }}
                        title={pastTitle(event)}
                      />
                    ))}
                    {dayEvents.length > (narrow ? 3 : 6) && (
                      <span className={`text-[10px] leading-none ${darkMode ? "text-gray-500" : "text-gray-400"}`}>
                        +{dayEvents.length - (narrow ? 3 : 6)}
                      </span>
                    )}
                  </div>
                )
              ) : (
                <div className="space-y-[3px]">
                  {dayEvents.slice(0, maxShown).map(pill)}
                  {dayEvents.length > maxShown && (
                    <p className={`px-1 text-[11px] font-semibold ${darkMode ? "text-gray-400" : "text-gray-500"}`}>
                      +{dayEvents.length - maxShown} more
                    </p>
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
