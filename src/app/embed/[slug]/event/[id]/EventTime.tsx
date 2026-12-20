"use client";

import { useSyncExternalStore } from "react";
import { formatInZone } from "@/lib/event-time";

const subscribe = () => () => {};

/**
 * Formats a date for the event detail page. With a zone, the server and browser
 * render the same text. Without one (a tenant on an untouched default zone and
 * no feed zone, see pickTimeZone), times are meant to be the viewer's local
 * time, which the server can't know: rendered there they would come out in the
 * server's zone, UTC. So they are rendered only in the browser, as the calendar
 * list does.
 */
export default function EventTime({
  date,
  pattern,
  zone,
}: {
  date: string;
  pattern: string;
  zone?: string;
}) {
  const inBrowser = useSyncExternalStore(subscribe, () => true, () => false);
  if (!zone && !inBrowser) return <span aria-hidden="true">&nbsp;</span>;
  return <>{formatInZone(date, pattern, zone)}</>;
}
