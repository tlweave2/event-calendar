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
// Other models, through any OpenAI-compatible endpoint, by name in --configs:
//   openai:<model>   uses OPENAI_API_KEY (and OPENAI_BASE_URL if set)
//   gemini:<model>   uses GEMINI_API_KEY on Google's OpenAI-compatible endpoint
//   ollama:<model>   a local vision model at http://localhost:11434 (no key, no cost)
//   e.g. --configs sonnet,haiku,ollama:qwen2.5vl:7b
// --max-per-calendar N keeps one big calendar from deciding the score.
// --flyers-only (with labels) runs only on images labeled as flyers.
//
// Score reads made some other way (e.g. a Claude Code session reading the
// images itself, see scripts/flyer-eval-claude.md), with no API calls:
//   npx tsx scripts/flyer-eval.ts --csv eval-data/flyers-text.csv --reads eval-data/claude-reads.jsonl
//
// Start times are also sorted by why they missed (see checkStart), so events
// stored wrong by the old time-zone bug don't count against the model.
//
// Results are printed and saved to eval-results/<timestamp>.json.

import { existsSync, readFileSync, mkdirSync, writeFileSync } from "node:fs";
import Anthropic from "@anthropic-ai/sdk";
import sharp from "sharp";
import { flyerPrompt, normalizeTimes, scanCost } from "../src/lib/flyer-extraction";
import {
  FIELDS,
  STRICT_FIELDS,
  checkStart,
  countedFields,
  isJunkTitle,
  parseCsv,
  scoreClose,
  scoreFlyer,
  type Field,
  type Label,
  type StartCheck,
  type Truth,
} from "../src/lib/flyer-eval-score";

type Config = {
  name: string;
  model: string;
  /** OpenAI-compatible endpoint; unset means the Anthropic API. */
  openai?: { baseUrl: string; apiKeyEnv?: string };
  /** Longest image side in pixels; undefined sends the original upload. */
  maxSide?: number;
  params: Partial<Anthropic.MessageCreateParamsNonStreaming>;
};

const CONFIGS: Config[] = [
  {
    // What production runs today.
    name: "sonnet",
    model: "claude-sonnet-5-5",
    params: { max_tokens: 4000, output_config: { effort: "low" } },
  },
  {
    name: "haiku",
    model: "claude-haiku-5-5",
    params: { max_tokens: 2000, thinking: { type: "disabled" }, output_config: { effort: "low" } },
  },
  {
    name: "haiku-small",
    model: "claude-haiku-5-5",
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
// --set eval-data/sets/<name> scores against a frozen set (see
// scripts/flyer-set-freeze.ts): its answers, labels and local images.
const setDir = flag("--set");
const csvPath = setDir ? `${setDir}/answers.csv` : (flag("--csv") ?? "eval-data/flyers.csv");
const wanted = flag("--configs")?.split(",");
const maxPerCalendar = Number(flag("--max-per-calendar") ?? Infinity);

/** "provider:model" names for models outside the built-in list. */
function externalConfig(name: string): Config | undefined {
  const i = name.indexOf(":");
  if (i < 0) return undefined;
  const provider = name.slice(0, i);
  const model = name.slice(i + 1);
  const endpoints: Record<string, Config["openai"]> = {
    openai: { baseUrl: process.env.OPENAI_BASE_URL ?? "https://api.openai.com/v1", apiKeyEnv: "OPENAI_API_KEY" },
    gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", apiKeyEnv: "GEMINI_API_KEY" },
    ollama: { baseUrl: process.env.OLLAMA_BASE_URL ?? "http://localhost:11434/v1" },
  };
  const openai = endpoints[provider];
  return openai ? { name, model, openai, params: {} } : undefined;
}

const readsPath = flag("--reads");

const configs: Config[] = readsPath
  ? [{ name: flag("--name") ?? "claude-session", model: "session", params: {} }]
  : wanted
  ? wanted.map((w) => CONFIGS.find((c) => c.name === w) ?? externalConfig(w)).filter((c): c is Config => !!c)
  : CONFIGS;

type Flyer = {
  eventId: string;
  imageUrl: string;
  year: number;
  calendar: string;
  offsetMin: number;
  inSeries: boolean;
  junk: boolean;
  ocrTime?: boolean;
  truth: Truth;
};

// Optional labels from a separate pass (one JSON object per line:
// {"eventId": "...", "isFlyer": true, "showsDate": true, ...}); see Label.
const labels = new Map<string, Label>();
const labelsPath =
  flag("--labels") ?? (setDir && existsSync(`${setDir}/labels.jsonl`) ? `${setDir}/labels.jsonl` : undefined);
if (labelsPath) {
  for (const line of readFileSync(labelsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const { eventId, ...label } = JSON.parse(line) as Label & { eventId: string };
    labels.set(eventId, label);
  }
}

// --flyers-only skips images the labels call "not a flyer" and junk test
// rows: they're never scored, so running a model on them only costs time.
const flyersOnly = args.includes("--flyers-only");

const perCalendar = new Map<string, number>();
const flyers: Flyer[] = parseCsv(readFileSync(csvPath, "utf8"))
  .filter((r) => !flyersOnly || (labels.get(r.event_id)?.isFlyer === true && !isJunkTitle(r.title ?? "")))
  .filter((r) => {
    const n = (perCalendar.get(r.tenant ?? "") ?? 0) + 1;
    perCalendar.set(r.tenant ?? "", n);
    return n <= maxPerCalendar;
  })
  .slice(0, limit)
  .map((r) => ({
    eventId: r.event_id,
    imageUrl: r.image_url,
    year: Number(r.scan_year) || new Date().getFullYear(),
    calendar: r.tenant ?? "",
    offsetMin: Number(r.offset_min) || 0,
    inSeries: r.in_series === "1",
    junk: isJunkTitle(r.title ?? ""),
    ocrTime: r.ocr_time === undefined ? undefined : r.ocr_time === "1",
    truth: {
      startLocal: r.start_local,
      endLocal: r.end_local,
      title: r.title,
      locationName: r.location_name,
      address: r.address,
      cost: r.cost,
    },
  }));

if (readsPath) {
  // One JSON object per line: {"eventId": "...", "fields": {...}} as the prompt asks.
  const reads = new Map<string, Record<string, unknown>>();
  for (const line of readFileSync(readsPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const r = JSON.parse(line) as { eventId: string; fields: Record<string, unknown> };
    reads.set(r.eventId, r.fields);
  }
  const results: Result[] = flyers.map((flyer) => {
    const fields = reads.get(flyer.eventId);
    const base = { eventId: flyer.eventId, config: configs[0].name, inputTokens: 0, outputTokens: 0, ms: 0 };
    return fields ? { ...base, ok: true, ...parseFields(JSON.stringify(fields), flyer) } : { ...base, ok: false, error: "no_read" };
  });
  report(results);
  process.exit(0);
}

console.log(`${flyers.length} flyers x ${configs.length} setups (${configs.map((c) => c.name).join(", ")}) = ${flyers.length * configs.length} API calls`);
if (!run) {
  console.log("Dry run. Add --run to call the API.");
  process.exit(0);
}

const client = configs.some((c) => !c.openai) ? new Anthropic() : (undefined as unknown as Anthropic);

type Result = {
  eventId: string;
  config: string;
  ok: boolean;
  error?: string;
  fields?: Record<string, unknown>;
  score?: Record<Field, boolean>;
  startCheck?: StartCheck;
  /** Fields that count in the clean score (see countedFields). */
  counted?: Field[];
  inputTokens: number;
  outputTokens: number;
  ms: number;
};

async function loadImage(url: string, maxSide?: number, eventId?: string): Promise<{ data: string; mediaType: string }> {
  // A frozen set reads its own copy of the image, so the flyer can't change under it.
  const local = setDir && eventId ? `${setDir}/images/${eventId}.png` : undefined;
  const res = local ? undefined : await fetch(url);
  if (res && !res.ok) throw new Error(`image ${res.status}`);
  const buf = local ? readFileSync(local) : Buffer.from(await res!.arrayBuffer());
  if (!maxSide) {
    const mediaType = local ? "image/png" : (res!.headers.get("content-type")?.split(";")[0] ?? "image/jpeg");
    return { data: buf.toString("base64"), mediaType };
  }
  const small = await sharp(buf)
    .rotate()
    .resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer();
  return { data: small.toString("base64"), mediaType: "image/jpeg" };
}

/** One call to an OpenAI-compatible chat endpoint; returns the text and token counts. */
async function callOpenAICompatible(config: Config, image: { data: string; mediaType: string }, prompt: string) {
  const key = config.openai!.apiKeyEnv ? process.env[config.openai!.apiKeyEnv] : undefined;
  if (config.openai!.apiKeyEnv && !key) throw new Error(`${config.openai!.apiKeyEnv} is not set`);
  const res = await fetch(`${config.openai!.baseUrl.replace(/\/$/, "")}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({
      model: config.model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: `data:${image.mediaType};base64,${image.data}` } },
            { type: "text", text: prompt },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 150)}`);
  const body = (await res.json()) as {
    choices?: { message?: { content?: string }; finish_reason?: string }[];
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };
  return {
    text: body.choices?.[0]?.message?.content ?? "",
    stop: body.choices?.[0]?.finish_reason ?? "",
    inputTokens: body.usage?.prompt_tokens ?? 0,
    outputTokens: body.usage?.completion_tokens ?? 0,
  };
}

function parseFields(text: string, flyer: Flyer) {
  const fields = normalizeTimes(JSON.parse(text.replace(/```json|```/g, "").trim()));
  const startCheck = checkStart(fields.startAt, flyer.truth, flyer.offsetMin);
  return {
    fields,
    score: scoreFlyer(fields, flyer.truth),
    startCheck,
    counted: countedFields({ ...flyer, label: labels.get(flyer.eventId) }, startCheck),
  };
}

async function runOne(flyer: Flyer, config: Config): Promise<Result> {
  const base = { eventId: flyer.eventId, config: config.name, inputTokens: 0, outputTokens: 0 };
  const started = Date.now();
  try {
    const image = await loadImage(flyer.imageUrl, config.maxSide, flyer.eventId);
    if (config.openai) {
      const out = await callOpenAICompatible(config, image, flyerPrompt(flyer.year));
      const usage = { inputTokens: out.inputTokens, outputTokens: out.outputTokens };
      const ms = Date.now() - started;
      if (out.stop === "length") return { ...base, ...usage, ms, ok: false, error: "max_tokens" };
      try {
        return { ...base, ...usage, ms, ok: true, ...parseFields(out.text, flyer) };
      } catch {
        return { ...base, ...usage, ms, ok: false, error: "unparseable_response" };
      }
    }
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
      return { ...base, ...usage, ms, ok: true, ...parseFields(text, flyer) };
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
  report(await pool(jobs, 4, ({ flyer, config }) => runOne(flyer, config)));
}

function report(results: Result[]) {
  const pct = (n: number, d: number) => (d ? `${((100 * n) / d).toFixed(0)}%` : "-");
  const rows = configs.map((config) => {
    const mine = results.filter((r) => r.config === config.name);
    const scored = mine.filter((r) => r.score);
    const cost = mine.reduce((sum, r) => sum + scanCost(config.model, r.inputTokens, r.outputTokens), 0);
    const row: Record<string, string> = { setup: config.name };
    for (const f of FIELDS) {
      row[STRICT_FIELDS.includes(f) ? f : `${f}*`] = pct(scored.filter((r) => r.score![f]).length, mine.length);
    }
    row.failed = String(mine.length - scored.length);
    // Start time with stored-data artifacts set aside (see checkStart).
    const checks = scored.map((r) => r.startCheck);
    const fair = checks.filter((c) => c === "match" || c === "miss" || c === "date_only").length;
    row["start (fair)"] = pct(checks.filter((c) => c === "match" || c === "date_only").length, fair);
    row["tz/no-time skipped"] = String(checks.filter((c) => c === "tz_shift" || c === "no_time_published").length);
    row["$/flyer"] = config.openai && config.openai.apiKeyEnv === undefined
      ? "0 (local)"
      : (cost / Math.max(mine.length, 1)).toFixed(5);
    row["avg sec"] = (mine.reduce((s, r) => s + r.ms, 0) / Math.max(mine.length, 1) / 1000).toFixed(1);
    return row;
  });

  console.table(rows);
  console.log("* wording fields lean toward the production model's guesses; judge mainly on the others.");

  // Clean score: each field out of only the flyers that can answer it, with
  // junk rows, non-flyers, recurring or multi-date flyers and stored-time
  // artifacts set aside. Uses --labels when given, else the CSV's flags.
  // End time only counts where the published event has one: a blank end
  // means the organizer chose not to set one, not that the flyer has none.
  const byId = new Map(flyers.map((f) => [f.eventId, f]));
  // A field the model left blank while the published event has a value was
  // most likely added later by the organizer, not printed on the flyer. When
  // the labels don't say whether the flyer shows that field, it's set aside
  // and counted separately instead of as a miss.
  const fieldKey: Record<Field, string> = {
    date: "startAt", "start time": "startAt", "end time": "endAt", cost: "cost",
    title: "title", venue: "locationName", address: "address",
  };
  const truthKey: Record<Field, keyof Truth> = {
    date: "startLocal", "start time": "startLocal", "end time": "endLocal", cost: "cost",
    title: "title", venue: "locationName", address: "address",
  };
  const labelKey: Record<Field, keyof Label | undefined> = {
    date: "showsDate", "start time": "showsTime", "end time": "showsEndTime", cost: "showsCost",
    title: undefined, venue: "showsVenue", address: "showsAddress",
  };
  const addedLater = (r: Result, f: Field) => {
    const k = labelKey[f];
    // A label that says the flyer shows the field makes a blank read a real miss.
    if (k && labels.get(r.eventId)?.[k] === true) return false;
    const model = String(r.fields?.[fieldKey[f]] ?? "").trim();
    return !model && !!String(byId.get(r.eventId)?.truth[truthKey[f]] ?? "").trim();
  };
  const counts = (r: Result, f: Field) => {
    const t = byId.get(r.eventId)?.truth;
    if (!r.counted!.includes(f) || addedLater(r, f)) return false;
    // End time only where the published event has a real end (not blank, not equal to the start).
    return f !== "end time" || (!!t?.endLocal && t.endLocal !== t.startLocal);
  };
  const close = (r: Result) => scoreClose(r.fields!, byId.get(r.eventId)!.truth);
  const clean = configs.map((config) => {
    const scored = results.filter((r) => r.config === config.name && r.score && r.counted);
    const row: Record<string, string> = { setup: config.name };
    for (const f of FIELDS) {
      const counted = scored.filter((r) => counts(r, f));
      row[f] = `${pct(counted.filter((r) => r.score![f]).length, counted.length)} of ${counted.length}`;
    }
    for (const f of ["cost", "title", "venue", "address"] as const) {
      const counted = scored.filter((r) => counts(r, f));
      row[`${f}~`] = pct(counted.filter((r) => close(r)[f]).length, counted.length);
    }
    const later = (["title", "end time", "cost", "venue", "address"] as Field[])
      .map((f) => `${f} ${scored.filter((r) => r.counted!.includes(f) && addedLater(r, f)).length}`)
      .join(", ");
    row["set aside: blank read, published filled"] = later;
    return row;
  });
  console.log(labelsPath ? "Clean score (with labels):" : "Clean score (no labels file, so CSV flags only):");
  console.table(clean);
  console.log("~ close match: extra or missing words allowed, and free equals blank for cost.");

  if (labels.size) {
    const all = flyers.map((f) => ({ f, l: labels.get(f.eventId) }));
    const n = (p: (x: { f: Flyer; l?: Label }) => boolean) => all.filter(p).length;
    console.log("Labels:");
    console.table({
      flyers: n((x) => !!x.l?.isFlyer),
      "not a flyer": n((x) => x.l?.isFlyer === false),
      unlabeled: n((x) => !x.l),
      "junk test rows": n((x) => x.f.junk),
      "shows a date": n((x) => !!x.l?.isFlyer && !!x.l.showsDate),
      "shows a time": n((x) => !!x.l?.isFlyer && !!x.l.showsTime),
      recurring: n((x) => !!x.l?.isFlyer && !!x.l.recurring),
      "several dates": n((x) => !!x.l?.isFlyer && !!x.l.multipleDates),
      "one date of a series": n((x) => !!x.l?.isFlyer && x.f.inSeries),
    });
  }

  // --review <jsonl> compares the automatic score with a hand review of the
  // misses: one line per miss, {"eventId", "field", "verdict"} where verdict is
  // misread, published_wrong, scorer_strict or unclear. Shows how far the
  // automatic score is from the reviewed one, and which reviewed rows the
  // close match still rejects.
  const reviewPath = flag("--review");
  if (reviewPath) {
    const verdicts = new Map<string, string>();
    for (const line of readFileSync(reviewPath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const v = JSON.parse(line) as { eventId: string; field: Field; verdict: string };
      verdicts.set(`${v.eventId}|${v.field}`, v.verdict);
    }
    for (const config of configs) {
      const scored = results.filter((r) => r.config === config.name && r.score && r.counted);
      const table: Record<string, string>[] = [];
      const stillStrict: Record<string, string>[] = [];
      for (const f of FIELDS) {
        const counted = scored.filter((r) => counts(r, f));
        const isClose = (r: Result) => (f in close(r) ? close(r)[f as "cost" | "title" | "venue" | "address"] : false);
        const auto = counted.filter((r) => r.score![f] || isClose(r)).length;
        const misreads = counted.filter((r) => !r.score![f] && verdicts.get(`${r.eventId}|${f}`) === "misread").length;
        table.push({
          field: f,
          scored: String(counted.length),
          "auto (exact or close)": pct(auto, counted.length),
          "reviewed (misreads only)": pct(counted.length - misreads, counted.length),
        });
        for (const r of counted.filter((r) => !r.score![f] && !isClose(r) && verdicts.get(`${r.eventId}|${f}`) === "scorer_strict")) {
          stillStrict.push({
            field: f,
            event: r.eventId.slice(0, 8),
            model: String(r.fields![fieldKey[f]] ?? "").slice(0, 45),
            published: String(byId.get(r.eventId)!.truth[truthKey[f]] ?? "").slice(0, 45),
          });
        }
      }
      console.log(`\nAutomatic vs reviewed, ${config.name}:`);
      console.table(table);
      console.log(`Reviewed as "scorer too strict" but still rejected: ${stillStrict.length}`);
      if (stillStrict.length) console.table(stillStrict.slice(0, 40));
    }
  }

  // --show-misses N prints up to N misses per field, model vs published, so
  // you can tell real misreads from scoring problems. Local only: it's customer data.
  const showMisses = Number(flag("--show-misses") ?? 0);
  if (showMisses) {
    for (const f of FIELDS) {
      const closeOk = (r: Result) => f in close(r) && close(r)[f as "cost" | "title" | "venue" | "address"];
      const misses = results
        .filter((r) => r.score && r.counted && counts(r, f) && !r.score[f] && !closeOk(r))
        .slice(0, showMisses);
      if (!misses.length) continue;
      console.log(`\nMisses, ${f}:`);
      console.table(
        misses.map((r) => ({
          event: r.eventId.slice(0, 8),
          model: String(r.fields![fieldKey[f]] ?? "").slice(0, 50),
          published: String(byId.get(r.eventId)!.truth[truthKey[f]] ?? "").slice(0, 50),
        })),
      );
    }
  }

  mkdirSync("eval-results", { recursive: true });
  const file = `eval-results/${new Date().toISOString().replace(/[:.]/g, "-")}.json`;
  writeFileSync(file, JSON.stringify({ configs, rows, clean, results }, null, 2));
  console.log(`Saved ${file}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
