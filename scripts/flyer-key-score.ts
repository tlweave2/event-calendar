// Scores model reads against the hand-checked answer key (src/lib/flyer-key.ts).
//
//   npx tsx scripts/flyer-key-score.ts --set eval-data/sets/flyers-v3 \
//     --reads claude=eval-data/claude-reads.jsonl --results eval-results/<qwen run>.json
//
// For each source and field: right, blank (left out, flyer shows it), wrong
// (different value) and made up (flyer doesn't show it). Wrong and made-up
// answers are worse than blanks: they send people to the wrong time or price.
import { readFileSync } from "node:fs";
import { KEY_FIELDS, compareToKey, parseKey, type KeyOutcome } from "../src/lib/flyer-key";
import { loadReads, multiFlag } from "./flyer-reads";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const setDir = flag("--set");
if (!setDir) throw new Error("Pass --set eval-data/sets/<name>");
const key = parseKey(readFileSync(flag("--key") ?? `${setDir}/key.jsonl`, "utf8"));
const reads = loadReads(multiFlag(args, "--reads"), multiFlag(args, "--results"));
const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(0)}%` : "-");

console.log(`${key.size} flyers in the key.`);
for (const [source, m] of reads) {
  const table: Record<string, string>[] = [];
  for (const f of KEY_FIELDS) {
    const tally: Record<KeyOutcome | "no read", number> = { right: 0, blank: 0, wrong: 0, made_up: 0, "no read": 0 };
    for (const entry of key.values()) {
      if (entry.skip.includes(f)) continue;
      const read = m.get(entry.eventId);
      if (!read) {
        tally["no read"]++;
        continue;
      }
      tally[compareToKey(read, entry, f)]++;
    }
    const n = tally.right + tally.blank + tally.wrong + tally.made_up;
    table.push({
      field: f,
      scored: String(n),
      right: pct(tally.right, n),
      blank: String(tally.blank),
      wrong: String(tally.wrong),
      "made up": String(tally.made_up),
      ...(tally["no read"] ? { "no read": String(tally["no read"]) } : {}),
    });
  }
  console.log(`\n${source}:`);
  console.table(table);
}

// --show-wrong N lists wrong and made-up answers per source, to read by eye.
const showWrong = Number(flag("--show-wrong") ?? 0);
if (showWrong) {
  for (const [source, m] of reads) {
    const rows: Record<string, string>[] = [];
    for (const entry of key.values()) {
      const read = m.get(entry.eventId);
      if (!read) continue;
      for (const f of KEY_FIELDS) {
        if (entry.skip.includes(f)) continue;
        const o = compareToKey(read, entry, f);
        if (o !== "wrong" && o !== "made_up") continue;
        const k = { title: "title", date: "startAt", "start time": "startAt", "end time": "endAt", cost: "cost", venue: "locationName", address: "address" }[f];
        rows.push({
          event: entry.eventId.slice(0, 8),
          field: f,
          outcome: o,
          read: String(read[k] ?? "").slice(0, 40),
          key: String((entry.fields as Record<string, string>)[k] ?? "").slice(0, 40),
        });
      }
    }
    console.log(`\nWrong or made up, ${source}:`);
    console.table(rows.slice(0, showWrong));
  }
}
