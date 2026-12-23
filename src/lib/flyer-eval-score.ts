// Scoring for the flyer eval: compares what a model read from a flyer with the
// event as published. Used by scripts/flyer-eval.ts.

/** The published values for one flyer, as exported by scripts/flyer-eval-export.sql. */
export type Truth = {
  startLocal: string; // "YYYY-MM-DD" when date only, else "YYYY-MM-DDTHH:MM"
  endLocal: string; // "" when there is no end
  title: string;
  locationName: string;
  address: string;
  cost: string;
};

export const FIELDS = ["date", "start time", "end time", "cost", "title", "venue", "address"] as const;
export type Field = (typeof FIELDS)[number];

/**
 * Fields whose right answer doesn't depend on wording. Customers start from
 * the production model's guesses, so wording fields (title, venue, address)
 * lean toward that model; judge models mainly on these.
 */
export const STRICT_FIELDS: Field[] = ["date", "start time", "end time", "cost"];

const loose = (s: unknown) =>
  (typeof s === "string" ? s : "").toLowerCase().replace(/[^a-z0-9$]+/g, " ").trim();

const str = (s: unknown) => (typeof s === "string" ? s.trim() : "");

/** Scores one flyer: true for each field the model got right. */
export function scoreFlyer(fields: Record<string, unknown>, truth: Truth): Record<Field, boolean> {
  const start = str(fields.startAt);
  return {
    date: start.slice(0, 10) === truth.startLocal.slice(0, 10),
    "start time": start === truth.startLocal,
    "end time": str(fields.endAt) === truth.endLocal,
    cost: loose(fields.cost) === loose(truth.cost),
    title: loose(fields.title) === loose(truth.title),
    venue: loose(fields.locationName) === loose(truth.locationName),
    address: loose(fields.address) === loose(truth.address),
  };
}

/** Parses CSV text (RFC 4180: quoted fields, doubled quotes, newlines in quotes). */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') {
        quoted = false;
      } else {
        cell += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += c;
    }
  }
  if (cell || row.length) {
    row.push(cell);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((c) => c !== ""));
  if (!header) return [];
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ""])));
}

/**
 * Why a start time didn't match, so bugs in the stored data aren't counted as
 * model misses:
 * - "match": same date and time.
 * - "tz_shift": off by exactly the calendar's UTC offset, or a whole multiple
 *   of it. Events saved before the Dec 20, 2026 time-zone fix could be stored
 *   that way (flyer import read times as UTC; each admin edit moved them).
 * - "no_time_published": published at midnight with no end time, which events
 *   that had no set time were saved as before date-only events existed.
 * - "date_only": the published event has no time, and the model gave the date.
 * - "miss": anything else, a real disagreement.
 */
export type StartCheck = "match" | "tz_shift" | "no_time_published" | "date_only" | "miss";

const toMinutes = (s: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?$/.exec(s);
  if (!m) return null;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0)) / 60000;
};

export function checkStart(modelStart: unknown, truth: Truth, offsetMinutes: number): StartCheck {
  const start = str(modelStart);
  if (start === truth.startLocal) return "match";
  if (truth.startLocal.length === 10) return start.slice(0, 10) === truth.startLocal ? "date_only" : "miss";
  if (truth.startLocal.endsWith("T00:00") && !truth.endLocal) {
    if (start.slice(0, 10) === truth.startLocal.slice(0, 10)) return "no_time_published";
  }
  const a = toMinutes(start);
  const b = toMinutes(truth.startLocal);
  if (a === null || b === null || start.length !== 16 || !offsetMinutes) return "miss";
  const diff = b - a;
  return diff !== 0 && diff % offsetMinutes === 0 && Math.abs(diff / offsetMinutes) <= 3 ? "tz_shift" : "miss";
}

/**
 * What a separate labeling pass says a flyer image can answer, so the score
 * only asks for what the flyer shows. See scripts/flyer-eval-claude.md.
 */
export type Label = {
  isFlyer: boolean; // false for logos, photos and images with no event details
  showsDate: boolean;
  showsTime: boolean;
  recurring: boolean; // "Every Tuesday": the published row is one occurrence
  multipleDates: boolean; // several dates; the published row is one of them
  // Which other fields are printed on the flyer (newer label files only).
  showsEndTime?: boolean;
  showsCost?: boolean;
  showsVenue?: boolean;
  showsAddress?: boolean;
};

/** Test rows like "test event", "gggg" or "trff". */
export function isJunkTitle(title: string): boolean {
  const t = title.trim();
  return t.length < 5 || /\btest\b/i.test(t);
}

/**
 * The fields that count for one flyer in the clean score: nothing for junk
 * rows or non-flyers; the date only when the flyer shows one date; times only
 * when it also shows a time and the stored time isn't a known artifact.
 */
export function countedFields(
  info: { label?: Label; inSeries: boolean; junk: boolean; ocrTime?: boolean },
  startCheck: StartCheck | undefined,
): Field[] {
  const { label } = info;
  if (info.junk || label?.isFlyer === false) return [];
  const out: Field[] = ["title"];
  if (label?.showsCost !== false) out.push("cost");
  if (label?.showsVenue !== false) out.push("venue");
  if (label?.showsAddress !== false) out.push("address");
  const dateOk = !info.inSeries && (label ? label.showsDate && !label.recurring && !label.multipleDates : true);
  if (!dateOk) return out;
  out.push("date");
  const showsTime = label ? label.showsTime : info.ocrTime !== false;
  if (showsTime && startCheck !== "tz_shift" && startCheck !== "no_time_published") {
    out.push("start time");
    if (label?.showsEndTime !== false) out.push("end time");
  }
  return out;
}

const STOP = new Set(["the", "a", "an", "at", "and", "of", "in", "on", "for", "with", "to", "presents"]);
const ABBREV: Record<string, string> = {
  st: "street", ave: "avenue", av: "avenue", blvd: "boulevard", rd: "road", dr: "drive", ln: "lane",
  ct: "court", hwy: "highway", pkwy: "parkway", pl: "place", sq: "square", ne: "northeast", nw: "northwest",
  se: "southeast", sw: "southwest", n: "north", s: "south", e: "east", w: "west", mt: "mount", ft: "fort",
  ctr: "center", centre: "center", "&": "and",
};
/** Words for a close match: no case, punctuation, years, ordinals or common abbreviations. */
const tokens = (s: unknown) =>
  new Set(
    (typeof s === "string" ? s : "")
      .toLowerCase()
      .replace(/\b(u)\.?\s?(s)\.?(?=\s|$)/g, "us") // U.S, U.S., U S -> us
      .replace(/[^a-z0-9&]+/g, " ")
      .split(" ")
      .map((w) => ABBREV[w] ?? w)
      .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
      .filter((w) => w && !STOP.has(w) && !/^(19|20)\d\d$/.test(w) && !/^\d+(st|nd|rd|th)$/.test(w)),
  );

/** Same words, allowing extra words on one side (e.g. a city added to a venue). */
function closeWords(a: unknown, b: unknown): boolean {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return !x.size && !y.size;
  // Spacing and hyphens ("Co-working" vs "Coworking"): one run of letters inside the other.
  const flat = (t: Set<string>) => [...t].join("");
  const fx = flat(x);
  const fy = flat(y);
  if (fx.length >= 4 && fy.length >= 4 && (fx.includes(fy) || fy.includes(fx))) return true;
  // An acronym on one side ("HMS" vs "Houston Media Source").
  const initials = (t: Set<string>) => [...t].map((w) => w[0]).join("");
  if ([...x].some((w) => w.length >= 2 && w === initials(y)) || [...y].some((w) => w.length >= 2 && w === initials(x))) {
    return true;
  }
  if (x.size === 1 || y.size === 1) {
    // One word on a side ("Bothell" vs "UW Bothell") matches if the other has it.
    const [one, other] = x.size === 1 ? [x, y] : [y, x];
    if (other.has([...one][0])) return true;
  }
  const both = [...x].filter((w) => y.has(w)).length;
  return both / Math.min(x.size, y.size) >= 0.8 || both / new Set([...x, ...y]).size >= 0.5;
}

const costNumbers = (s: unknown) => (loose(s).match(/\d+(?:\.\d+)?/g) ?? []).map(Number).sort((p, q) => p - q);

/** Cost: "free" and blank count as the same; otherwise the same prices. */
function closeCost(a: unknown, b: unknown): boolean {
  const x = costNumbers(a);
  const y = costNumbers(b);
  if (!x.length || !y.length) return !x.length && !y.length;
  return x.length === y.length ? x.every((v, i) => v === y[i]) : x.every((v) => y.includes(v)) || y.every((v) => x.includes(v));
}

/**
 * A looser check for the wording fields, since organizers often add or trim
 * words ("Cinco de Mayo Car Show" vs "Cinco de Mayo Car Show 2026").
 */
export function scoreClose(fields: Record<string, unknown>, truth: Truth) {
  return {
    cost: closeCost(fields.cost, truth.cost),
    title: closeWords(fields.title, truth.title),
    venue: closeWords(fields.locationName, truth.locationName),
    address: closeAddress(fields.address, truth.address),
  };
}

/** Address: the same house number and street name, ignoring city, state and zip. */
function closeAddress(a: unknown, b: unknown): boolean {
  const street = (s: unknown) => {
    const t = (typeof s === "string" ? s : "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .split(" ")
      .filter(Boolean)
      .map((w) => ABBREV[w] ?? w);
    const i = t.findIndex((w) => /^\d+[a-z]?$/.test(w));
    return i >= 0 && t[i + 1] ? `${t[i]} ${t[i + 1]}` : "";
  };
  const x = street(a);
  const y = street(b);
  // Two different house numbers are different addresses, whatever else matches.
  if (x && y) return x === y;
  return closeWords(a, b);
}
