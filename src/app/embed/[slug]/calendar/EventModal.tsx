"use client";

import Link from "next/link";
import { eventTimeRange, formatInZone } from "@/lib/event-time";
import { useTimeZone } from "@/lib/time-zone-context";
import { useEffect, useState } from "react";
import { useHostViewport } from "@/lib/embed-frame";
import { textOn, withAlpha } from "@/lib/embed-styles";
import { CalendarDays, MapPin, Ticket, X } from "lucide-react";
import { formatCost } from "@/lib/format";
import ImageLightbox from "./ImageLightbox";
import { flyerDownloadHref } from "@/lib/flyer-download";
import LinkifiedText from "@/components/LinkifiedText";

type CalendarEvent = {
  id: string;
  title: string;
  startAt: Date;
  endAt: Date | null;
  dateOnly?: boolean;
  category: { name: string; color: string | null } | null;
  locationName: string | null;
  address: string | null;
  description: string | null;
  cost: string | null;
  ticketUrl: string | null;
  imageUrl: string | null;
};

export default function EventModal({
  event,
  onClose,
  primaryColor,
  tenantSlug,
  darkMode = false,
}: {
  event: CalendarEvent;
  onClose: () => void;
  primaryColor: string | null;
  tenantSlug: string;
  darkMode?: boolean;
}) {
  const zone = useTimeZone();
  const accent = primaryColor ?? "#2563eb";
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const isGoogleEvent = event.id.startsWith("gcal_");
  // When embed.js sizes the iframe to fit, open where the visitor is looking.
  const viewport = useHostViewport();
  const frameStyle = viewport ? { top: viewport.top, height: viewport.height, bottom: "auto" } : undefined;

  useEffect(() => {
    if (lightboxOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [lightboxOpen, onClose]);

  return (
    <>
      <div
        className="fixed inset-0 z-40 bg-gray-950/50 backdrop-blur-[2px] motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200"
        onClick={lightboxOpen ? undefined : onClose}
      />

      <div
        className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center p-4"
        style={frameStyle}
      >
        <div
          role="dialog"
          aria-modal="true"
          aria-label={event.title}
          className={`pointer-events-auto relative max-h-full w-full max-w-md overflow-y-auto rounded-2xl shadow-2xl motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95 motion-safe:slide-in-from-bottom-2 motion-safe:duration-200 ${darkMode ? "bg-gray-900" : "bg-white"}`}
        >
          {event.imageUrl ? (
            <button
              type="button"
              onClick={() => setLightboxOpen(true)}
              className={`group relative block w-full cursor-zoom-in overflow-hidden ${darkMode ? "bg-black" : "bg-gray-100"}`}
              aria-label="View full flyer"
            >
              <img
                src={event.imageUrl}
                alt={event.title}
                className="max-h-64 w-full object-cover transition-transform duration-500 motion-safe:group-hover:scale-[1.02]"
              />
              <span className="absolute right-3 bottom-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-medium text-white backdrop-blur">
                View flyer
              </span>
            </button>
          ) : (
            <div className="h-1.5" style={{ backgroundColor: event.category?.color ?? accent }} />
          )}

          <button
            onClick={onClose}
            className="absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition-colors hover:bg-black/70"
            aria-label="Close event details"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="space-y-5 p-6">
            <div>
              {event.category && (
                <span
                  className={`mb-2 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ${darkMode ? "text-gray-200" : "text-gray-700"}`}
                  style={{ backgroundColor: withAlpha(event.category.color ?? accent, darkMode ? 0.22 : 0.14) }}
                >
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: event.category.color ?? accent }} />
                  {event.category.name}
                </span>
              )}
              <h2 className={`pr-8 text-xl leading-snug font-semibold tracking-tight ${darkMode ? "text-gray-50" : "text-gray-900"}`}>
                {event.title}
              </h2>
            </div>

            <div className={`space-y-2.5 text-sm ${darkMode ? "text-gray-300" : "text-gray-700"}`}>
              <div className="flex gap-3">
                <CalendarDays className={`mt-0.5 h-4 w-4 shrink-0 ${darkMode ? "text-gray-500" : "text-gray-400"}`} aria-hidden="true" />
                <span>
                  {formatInZone(event.startAt, "EEEE, MMMM d, yyyy", zone)}
                  {eventTimeRange(event, zone) && (
                    <span className={`block ${darkMode ? "text-gray-400" : "text-gray-500"}`}>{eventTimeRange(event, zone)}</span>
                  )}
                </span>
              </div>

              {event.locationName && (
                <div className="flex gap-3">
                  <MapPin className={`mt-0.5 h-4 w-4 shrink-0 ${darkMode ? "text-gray-500" : "text-gray-400"}`} aria-hidden="true" />
                  <span>
                    {event.locationName}
                    {event.address && <span className={`block ${darkMode ? "text-gray-400" : "text-gray-500"}`}>{event.address}</span>}
                  </span>
                </div>
              )}

              {formatCost(event.cost) && (
                <div className="flex gap-3">
                  <Ticket className={`mt-0.5 h-4 w-4 shrink-0 ${darkMode ? "text-gray-500" : "text-gray-400"}`} aria-hidden="true" />
                  <span>{formatCost(event.cost)}</span>
                </div>
              )}
            </div>

            {event.description && (
              <p className={`border-t pt-4 text-sm leading-relaxed whitespace-pre-wrap ${darkMode ? "border-white/10 text-gray-300" : "border-gray-100 text-gray-600"}`}>
                <LinkifiedText text={event.description} linkClassName={`underline break-all ${darkMode ? "text-blue-400" : "text-blue-600"}`} />
              </p>
            )}

            <div className="space-y-2">
              {!isGoogleEvent && event.ticketUrl && (
                <a
                  href={event.ticketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold transition-[filter] hover:brightness-110"
                  style={{ backgroundColor: accent, color: textOn(accent) }}
                >
                  Tickets / Register
                </a>
              )}

              {!isGoogleEvent && (
                <Link
                  href={`/embed/${tenantSlug}/event/${event.id}`}
                  className={`flex h-11 w-full items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${darkMode ? "border-white/10 text-gray-100 hover:bg-white/5" : "border-gray-200 text-gray-800 hover:bg-gray-50"}`}
                >
                  Full details & share
                </Link>
              )}

              {isGoogleEvent && event.ticketUrl && (
                <a
                  href={event.ticketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`flex h-11 w-full items-center justify-center rounded-xl border text-sm font-semibold transition-colors ${darkMode ? "border-white/10 text-gray-100 hover:bg-white/5" : "border-gray-200 text-gray-800 hover:bg-gray-50"}`}
                >
                  View in Google Calendar
                </a>
              )}
            </div>
          </div>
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
    </>
  );
}