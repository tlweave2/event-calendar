// Keeps only images that are flyers with writing on them, before the eval.
// Reads each image's text with Tesseract OCR (free, local), so the filter
// doesn't depend on any of the models being tested.
//
//   sudo apt install tesseract-ocr        (once)
//   npx tsx scripts/flyer-filter.ts [--csv eval-data/flyers.csv] [--min-words 8]
//
// Writes eval-data/flyers-text.csv: the same rows plus ocr_words and
// ocr_time (1 when a clock time like "7 PM" or "10:30" shows), keeping rows
// with at least --min-words words. Pass it to the eval with --csv.
// Each kept flyer is also saved as eval-data/images/<event_id>.png (at most
// 2000 px a side), so a Claude Code session can read them itself: see
// scripts/flyer-eval-claude.md.

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import { parseCsv } from "../src/lib/flyer-eval-score";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const csvPath = flag("--csv") ?? "eval-data/flyers.csv";
const outPath = flag("--out") ?? "eval-data/flyers-text.csv";
const minWords = Number(flag("--min-words") ?? 8);

const TIME = /\b(1[0-2]|0?[1-9])(:[0-5]\d)?\s*(a\.?m\.?|p\.?m\.?)|\b([01]?\d|2[0-3]):[0-5]\d\b|\bnoon\b/i;

async function ocr(url: string, savePath: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image ${res.status}`);
  const png = await sharp(Buffer.from(await res.arrayBuffer()))
    .rotate()
    .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
    .grayscale()
    .png()
    .toBuffer();
  writeFileSync(
    savePath,
    await sharp(Buffer.from(await (await fetch(url)).arrayBuffer()))
      .rotate()
      .resize({ width: 2000, height: 2000, fit: "inside", withoutEnlargement: true })
      .png()
      .toBuffer(),
  );
  return execFileSync("tesseract", ["stdin", "stdout", "--psm", "11"], {
    input: png,
    maxBuffer: 1 << 24,
    stdio: ["pipe", "pipe", "ignore"],
  }).toString();
}

const csvCell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

async function main() {
  const rows = parseCsv(readFileSync(csvPath, "utf8"));
  mkdirSync("eval-data/images", { recursive: true });
  const kept: Record<string, string>[] = [];
  let failed = 0;
  for (const [i, r] of rows.entries()) {
    try {
      const text = await ocr(r.image_url, `eval-data/images/${r.event_id}.png`);
      const words = (text.match(/[A-Za-z]{3,}/g) ?? []).length;
      if (words >= minWords) kept.push({ ...r, ocr_words: String(words), ocr_time: TIME.test(text) ? "1" : "0" });
    } catch {
      failed++;
    }
    if ((i + 1) % 25 === 0) console.log(`${i + 1}/${rows.length}`);
  }
  if (!kept.length) throw new Error("no flyers kept");
  const header = Object.keys(kept[0]);
  writeFileSync(outPath, [header.join(","), ...kept.map((r) => header.map((h) => csvCell(r[h] ?? "")).join(","))].join("\n") + "\n");
  const withTime = kept.filter((r) => r.ocr_time === "1").length;
  console.log(`${rows.length} images: kept ${kept.length} with writing (${withTime} show a clock time), ${failed} failed to load. Saved ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
