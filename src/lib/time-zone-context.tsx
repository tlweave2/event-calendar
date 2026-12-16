"use client";

import { createContext, useContext, type ReactNode } from "react";

const TimeZoneContext = createContext<string | undefined>(undefined);

/** Supplies the organization's time zone to the embed components below it. */
export function TimeZoneProvider({ zone, children }: { zone?: string; children: ReactNode }) {
  return <TimeZoneContext.Provider value={zone}>{children}</TimeZoneContext.Provider>;
}

/** The organization's time zone, or undefined to use the viewer's local zone. */
export function useTimeZone(): string | undefined {
  return useContext(TimeZoneContext);
}
