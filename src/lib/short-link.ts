/** The short public link for a calendar, e.g. https://www.useventful.com/c/clarkston. */
export function shortCalendarUrl(baseUrl: string, slug: string, page: "calendar" | "submit" = "calendar"): string {
  const base = `${baseUrl.replace(/\/$/, "")}/c/${slug}`;
  return page === "submit" ? `${base}/submit` : base;
}
