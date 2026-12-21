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
