const EXTENSIONS: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/heic": "heic",
  "image/avif": "avif",
};

/** A safe download filename for an event's flyer, e.g. "winter-swing-dance-flyer.jpg". */
export function flyerFilename(title: string, contentType: string): string {
  const base = title
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  const ext = EXTENSIONS[contentType] ?? contentType.split("/")[1]?.replace(/[^a-z0-9]/g, "") ?? "img";
  return `${base || "event"}-flyer.${ext || "img"}`;
}

/** The download link for an event's flyer, or null for events from a Google feed. */
export function flyerDownloadHref(slug: string, eventId: string): string | null {
  return eventId.startsWith("gcal_") ? null : `/embed/${slug}/event/${eventId}/flyer`;
}
