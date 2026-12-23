// Hand-checked answer key for the flyer eval: what each flyer actually says,
// so scores don't rest on published values that organizers edited later.
// One JSON object per line in eval-data/sets/<name>/key.jsonl:
//   {"eventId": "...", "fields": {"title": "...", "startAt": "YYYY-MM-DD[THH:MM]",
//    "endAt": "", "cost": "", "locationName": "", "address": ""}, "skip": ["date"]}
// An empty value means the flyer doesn't show that field, so a blank read is
// right and any value is made up. A field in skip isn't scored (for example
// the date of a flyer that lists several dates).

import { scoreClose, type Truth } from "./flyer-eval-score";

export const KEY_FIELDS = ["title", "date", "start time", "end time", "cost", "venue", "address"] as const;
export type KeyField = (typeof KEY_FIELDS)[number];

export type KeyEntry = {
  eventId: string;
  fields: { title: string; startAt: string; endAt: string; cost: string; locationName: string; address: string };
  skip: KeyField[];
};

/** How one read of one field compares with the key. */
export type KeyOutcome = "right" | "blank" | "wrong" | "made_up";

const s = (v: unknown) => (typeof v === "string" ? v.trim() : "");

export function valueOf(fields: Record<string, unknown>, f: KeyField): string {
  switch (f) {
    case "title":
      return s(fields.title);
    case "date":
      return s(fields.startAt).slice(0, 10);
    case "start time":
      return s(fields.startAt);
    case "end time":
      return s(fields.endAt);
    case "cost":
      return s(fields.cost);
    case "venue":
      return s(fields.locationName);
    case "address":
      return s(fields.address);
  }
}

/**
 * Compares one read with the key: right, blank (the flyer shows it but the
 * read left it out), wrong (a different value), or made_up (the flyer doesn't
 * show it but the read gave one). A wrong or made-up value sends someone to
 * the wrong place or price; a blank only gets filled in by hand.
 */
export function compareToKey(read: Record<string, unknown>, key: KeyEntry, f: KeyField): KeyOutcome {
  const want = valueOf(key.fields, f);
  const got = valueOf(read, f);
  if (!want) return got ? "made_up" : "right";
  if (!got) return "blank";
  if (f === "date" || f === "start time" || f === "end time") return got === want ? "right" : "wrong";
  const truth: Truth = {
    startLocal: "",
    endLocal: "",
    title: key.fields.title,
    locationName: key.fields.locationName,
    address: key.fields.address,
    cost: key.fields.cost,
  };
  const close = scoreClose(read, truth);
  const k = f === "venue" ? "venue" : (f as "title" | "cost" | "address");
  return close[k] ? "right" : "wrong";
}

export function parseKey(text: string): Map<string, KeyEntry> {
  const out = new Map<string, KeyEntry>();
  for (const line of text.split("\n")) {
    if (!line.trim()) continue;
    const e = JSON.parse(line) as KeyEntry;
    out.set(e.eventId, { ...e, skip: e.skip ?? [] });
  }
  return out;
}
