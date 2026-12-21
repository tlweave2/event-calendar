// Flyer eval: runs the same published flyers through several model setups and
// scores each against the event as published.
//
//   1. Export the test set with scripts/flyer-eval-export.sql into
//      eval-data/flyers.csv (eval-data/ is not committed: it's customer data).
//   2. Dry run (no API calls, shows what would run):
//        npx tsx scripts/flyer-eval.ts
//   3. Real run (calls the Anthropic API and costs money):
//        npx tsx scripts/flyer-eval.ts --run [--limit 20] [--configs sonnet,haiku-small]
//
// Results are printed and saved to eval-results/<timestamp>.json.

import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { flyerPrompt, normalizeTimes } from "../src/lib/flyer-extraction";
import { FIELDS, STRICT_FIELDS, parseCsv, scoreFlyer, type Field, type Truth } from "../src/lib/flyer-eval-score";

type Config = {
  name: string;
  model: string;
  /** USD per million input and output tokens (thinking counts as output). */
  price: { input: number; output: number };
  /** Longest image side in pixels; undefined sends the original upload. */
  maxSide?: number;
  params: Partial<Anthropic.MessageCreateParamsNonStreaming>;
};

const CONFIGS: Config[] = [
  {
    // What production runs today.
    name: "sonnet",
    model: "claude-sonnet-5-5",
    price: { input: 2, output: 10 },
    params: { max_tokens: 4000, output_config: { effort: "low" } },
  },
  {
    name: "haiku",
    model: "claude-haiku-5-5",
    price: { input: 0.1, output: 0.5 },
    params: { max_tokens: 2000, thinking: { type: "disabled" }, output_config: { effort: "low" } },
  },
  {
    name: "haiku-small",
    model: "claude-haiku-5-5",
    price: { input: 0.1, output: 0.5 },
    maxSide: 1200,
    params: { max_tokens: 2000, thinking: { type: "disabled" }, output_config: { effort: "low" } },
  },
];

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const run = args.includes("--run");
const limit = Number(flag("--limit") ?? Infinity);
const csvPath = flag("--csv") ?? "eval-data/flyers.csv";
const wanted = flag("--configs")?.split(",");
const configs = wanted ? CONFIGS.filter((c) => wanted.includes(c.name)) : CONFIGS;

type Flyer = { eventId: string; imageUrl: string; year: number; truth: Truth };

const flyers: Flyer[] = parseCsv(readFileSync(csvPath, "utf8"))
  .slice(0, limit)
  .map((r) => ({
    eventId: r.event_id,
    imageUrl: r.image_url,
    year: Number(r.scan_year) || new Date().getFullYear(),
    truth: {
      startLocal: r.start_local,
      endLocal: r.end_local,
      title: r.title,
      locationName: r.location_name,
      address: r.address,
      cost: r.cost,
    },
  }));

console.log(`${flyers.length} flyers x ${configs.length} setups (${configs.map((c) => c.name).join(", ")}) = ${flyers.length * configs.length} API calls`);
if (!run) {
  console.log("Dry run. Add --run to call the API.");
  process.exit(0);
}

const client = new Anthropic();

type Result = {
  eventId: string;
  config: string;
  ok: boolean;
  error?: string;
  fields?: Record<string, unknown>;
  score?: Record<Field, boolean>;
  inputTokens: number;
  outputTokens: number;
  ms: number;
};

async function loadImage(url: string, maxSide?: number): Promise<{ data: string; mediaType: string }> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`image ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!maxSide) {
    const mediaType = res.headers.get("content-type")?.split(";")[0] ?? "image/jpeg";
    return { data: buf.toString("base64"), mediaType };
  }
  const small = await sharp(buf)
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return { data: small.toString("base64"), mediaType: "image/jpeg" };
}

async function runOne(flyer: Flyer, config: Config): Promise<Result> {
  const base = { eventId: flyer.eventId, config: config.name, inputTokens: 0, outputTokens: 0 };
  const started = Date.now();
  try {
    const image = await loadImage(flyer.imageUrl, config.maxSide);
    const response = await client.messages.create({
      max_tokens: 4000,
      ...config.params,
      model: config.model,
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: {
                type: "base64",
                media_type: image.mediaType as "image/jpeg" | "image/png" | "image/gif" | "image/webp",
                data: image.data,
              },
            },
            { type: "text", text: flyerPrompt(flyer.year) },
          ],
        },
      ],
    });
    const usage = { inputTokens: response.usage.input_tokens, outputTokens: response.usage.output_tokens };
    const ms = Date.now() - started;
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      return { ...base, ...usage, ms, ok: false, error: response.stop_reason };
    }
    const text = response.content.find((b) => b.type === "text")?.text ?? "";
    try {
      const fields = normalizeTimes(JSON.parse(text.replace(/```json|```/g, "").trim()));
      return { ...base, ...usage, ms, ok: true, fields, score: scoreFlyer(fields, flyer.truth) };
    } catch {
      return { ...base, ...usage, ms, ok: false, error: "unparseable_response" };
    }
  } catch (err) {
    return { ...base, ms: Date.now() - started, ok: false, error: String(err).slice(0, 200) };
  }
}

// A few calls at a time keeps well under rate limits.
async function pool<T, R>(items: T[], size: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        process.stdout.write(".");
      }
    }),
  );
  process.stdout.write("\n");
  return out;
}

async function main() {
  const jobs = configs.flatMap((config) => flyers.map((flyer) => ({ flyer, config })));
  const results = await pool(jobs, 4, ({ flyer, config }) => runOne(flyer, config));

  const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(0)}%` : "-");
  const rows = configs.map((config) => {
    const mine = results.filter((r) => r.config === config.name);
    const scored = mine.filter((r) => r.score);
    const cost = mine.reduce(
      (sum, r) => sum + (r.inputTokens * config.price.input + r.outputTokens * config.price.output) / 1e6,
      0,
    );
    const row: Record<string, string> = { setup: config.name };
    for (const f of FIELDS) {
      row[STRICT_FIELDS.includes(f) ? f : `${f}*`] = pct(scored.filter((r) => r.score![f]).length, mine.length);
    }
    row.failed = String(mine.length - scored.length);
    row["$/flyer"] = (cost / Math.max(mine.length, 1)).toFixed(5);
    row["avg sec"] = (mine.reduce((s, r) => s + r.ms, 0) / Math.max(mine.length, 1) / 1000).toFixed(1);
    return row;
  });

  console.table(rows);
  console.log("* wording fields lean toward the production model's guesses; judge mainly on the others.");

  mkdirSync("eval-results", { recursive: true });
  const file = `eval-results/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify({ configs, rows, results }, null, 2));
  console.log(`Saved ${file}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
