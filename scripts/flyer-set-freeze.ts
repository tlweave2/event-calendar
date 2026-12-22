// Freezes the flyer test set so every later run (other models, Ollama,
// re-runs after a prompt change) is scored on exactly the same flyers.
//
//   npx tsx scripts/flyer-set-freeze.ts --name flyers-v1 \
//     [--csv eval-data/flyers.csv] [--labels eval-data/labels.jsonl] [--images eval-data/images]
//     [--fix-times-from eval-data/claude-reads.jsonl]
//
// --fix-times-from corrects the answers for times the old time-zone bug
// stored wrong: where a read's start is off from the published start by
// exactly the calendar's UTC offset (or a multiple, from repeat saves), the
// set's start and end move by that amount, so they match the flyer. Only the
// set changes, never the database. Check a few by eye: the manifest lists them.
//
// Writes eval-data/sets/<name>/:
//   answers.csv    the published values (the correct answers) and flags
//   labels.jsonl   what each image shows, if a labels file was given
//   images/        a copy of each flyer image
//   manifest.json  date, counts, each image's SHA-256, and which rows the
//                  clean score leaves out and why
// eval-data/ is never committed: it's organizers' data. Keep a private backup.
// Score against a set with: npx tsx scripts/flyer-eval.ts --set eval-data/sets/<name> ...

import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { checkStart, countedFields, isJunkTitle, parseCsv, type Label, type Truth } from "../src/lib/flyer-eval-score";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const name = flag("--name");
if (!name || !/^[\w.-]+$/.test(name)) throw new Error("Pass --name, e.g. --name flyers-v1");
const csvPath = flag("--csv") ?? "eval-data/flyers.csv";
const labelsPath = flag("--labels") ?? "eval-data/labels.jsonl";
const imagesDir = flag("--images") ?? "eval-data/images";
const dir = `eval-data/sets/${name}`;
if (existsSync(dir)) throw new Error(`${dir} already exists. Sets don't change: pick a new name.`);

const labels = new Map<string, Label>();
if (existsSync(labelsPath)) {
  for (const line of readFileSync(labelsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const { eventId, ...label } = JSON.parse(line) as Label & { eventId: string };
    labels.set(eventId, label);
  }
}

const csvText = readFileSync(csvPath, "utf8");
const rows = parseCsv(csvText).filter((r) => existsSync(`${imagesDir}/${r.event_id}.png`));

/** "YYYY-MM-DDTHH:MM" moved by some minutes. */
function addMinutes(local: string, minutes: number): string {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  const x = new Date(Date.UTC(y, mo - 1, da, h, mi) + minutes * 60000);
  return x.toISOString().slice(0, 16);
}
const minutesOf = (local: string) => {
  const [d, t] = local.split("T");
  const [y, mo, da] = d.split("-").map(Number);
  const [h, mi] = t.split(":").map(Number);
  return Date.UTC(y, mo - 1, da, h, mi) / 60000;
};

// Time-zone corrections, from a file of reads.
const fixesPath = flag("--fix-times-from");
const fixes = new Map<string, { startFrom: string; startTo: string; endFrom: string; endTo: string; shiftMinutes: number }>();
if (fixesPath) {
  const reads = new Map<string, Record<string, unknown>>();
  for (const line of readFileSync(fixesPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as { eventId: string; fields: Record<string, unknown> };
    reads.set(r.eventId, r.fields);
  }
  for (const r of rows) {
    const read = reads.get(r.event_id);
    if (!read) continue;
    const truth: Truth = {
      startLocal: r.start_local,
      endLocal: r.end_local,
      title: r.title,
      locationName: r.location_name,
      address: r.address,
      cost: r.cost,
    };
    if (checkStart(read.startAt, truth, Number(r.offset_min) || 0) !== "tz_shift") continue;
    const to = String(read.startAt);
    const shift = minutesOf(to) - minutesOf(r.start_local);
    const endTo = r.end_local ? addMinutes(r.end_local, shift) : "";
    fixes.set(r.event_id, { startFrom: r.start_local, startTo: to, endFrom: r.end_local, endTo, shiftMinutes: shift });
    r.start_local = to;
    r.end_local = endTo;
    r.time_fixed = "1";
  }
}
mkdirSync(`${dir}/images`, { recursive: true });

const flyers = rows.map((r) => {
  const src = `${imagesDir}/${r.event_id}.png`;
  copyFileSync(src, `${dir}/images/${r.event_id}.png`);
  const label = labels.get(r.event_id);
  const counted = countedFields(
    {
      label,
      inSeries: r.in_series === "1",
      junk: isJunkTitle(r.title ?? ""),
      ocrTime: r.ocr_time === undefined ? undefined : r.ocr_time === "1",
    },
    undefined,
  );
  const reasons = [
    isJunkTitle(r.title ?? "") && "test event",
    label?.isFlyer === false && "not a flyer",
    r.in_series === "1" && "one date of a series",
    label?.recurring && "recurring flyer",
    label?.multipleDates && "several dates",
    label && !label.showsDate && "no date on flyer",
    label && !label.showsTime && "no time on flyer",
  ].filter(Boolean);
  return {
    eventId: r.event_id,
    sha256: createHash("sha256").update(readFileSync(src)).digest("hex"),
    counted,
    leftOut: reasons,
    ...(fixes.has(r.event_id) ? { timeFixed: fixes.get(r.event_id) } : {}),
  };
});

// Only the rows that have an image go into the frozen answers, with any time fixes.
const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
const cols = [...Object.keys(rows[0]).filter((c) => c !== "time_fixed"), "time_fixed"];
writeFileSync(
  `${dir}/answers.csv`,
  [cols.join(","), ...rows.map((r) => cols.map((c) => csvCell(r[c] ?? (c === "time_fixed" ? "0" : ""))).join(","))].join("\n") + "\n",
);
if (labels.size) {
  writeFileSync(
    `${dir}/labels.jsonl`,
    rows.filter((r) => labels.has(r.event_id)).map((r) => JSON.stringify({ eventId: r.event_id, ...labels.get(r.event_id) })).join("\n") + "\n",
  );
}
writeFileSync(
  `${dir}/manifest.json`,
  JSON.stringify(
    {
      name,
      frozenAt: new Date().toISOString(),
      source: "scripts/flyer-eval-export-all.sql (published events, read-only)",
      flyers: flyers.length,
      labeled: labels.size ? rows.filter((r) => labels.has(r.event_id)).length : 0,
      countedForDate: flyers.filter((f) => f.counted.includes("date")).length,
      countedForTime: flyers.filter((f) => f.counted.includes("start time")).length,
      timesFixed: fixes.size,
      note: fixes.size
        ? "Start and end times of rows with timeFixed were moved to match the flyer (Dec 20, 2026 time-zone bug). The live database is unchanged."
        : "No time fixes: rows stored wrong by the Dec 20, 2026 time-zone bug are left out per run (checkStart: tz_shift).",
      items: flyers,
    },
    null,
    2,
  ),
);
console.log(`Froze ${flyers.length} flyers into ${dir} (${labels.size ? "with" : "without"} labels).`);
