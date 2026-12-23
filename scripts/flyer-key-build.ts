// Builds a local review page for the answer key (see src/lib/flyer-key.ts).
//
//   npx tsx scripts/flyer-key-build.ts --set eval-data/sets/flyers-v3 \
//     --reads claude=eval-data/claude-reads.jsonl --results eval-results/<qwen run>.json \
//     [--review eval-data/review-v3.jsonl]
//
// Writes <set>/key-review.html. Open it in a browser: each flyer shows its
// image, the published value and each model's read, with a suggested answer
// filled in. Flyers where everything agrees are marked done; the rest are
// listed first for you to check. Fix any field by typing or clicking a value,
// then press "Download key" and move key.jsonl into the set folder.
// Progress is saved in the browser as you go. If <set>/key.jsonl already
// exists, the page starts from it. The page shows organizers' flyers: keep it local.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isJunkTitle, parseCsv, type Label } from "../src/lib/flyer-eval-score";
import { parseKey } from "../src/lib/flyer-key";
import { loadReads, multiFlag } from "./flyer-reads";

const args = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const setDir = flag("--set");
if (!setDir) throw new Error("Pass --set eval-data/sets/<name>");
const reads = loadReads(multiFlag(args, "--reads"), multiFlag(args, "--results"));
if (!reads.size) throw new Error("Pass at least one --reads or --results");

const labels = new Map<string, Label>();
if (existsSync(`${setDir}/labels.jsonl`)) {
  for (const line of readFileSync(`${setDir}/labels.jsonl`, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const { eventId, ...l } = JSON.parse(line) as Label & { eventId: string };
    labels.set(eventId, l);
  }
}
const verdicts = new Map<string, string>();
const reviewPath = flag("--review");
if (reviewPath) {
  for (const line of readFileSync(reviewPath, "utf8").split("\n")) {
    if (!line.trim()) continue;
    const v = JSON.parse(line) as { eventId: string; field: string; verdict: string };
    verdicts.set(`${v.eventId}|${v.field}`, v.verdict);
  }
}
const existing = existsSync(`${setDir}/key.jsonl`) ? parseKey(readFileSync(`${setDir}/key.jsonl`, "utf8")) : new Map();

const rows = parseCsv(readFileSync(`${setDir}/answers.csv`, "utf8")).filter((r) => {
  const l = labels.get(r.event_id);
  return (labels.size ? l?.isFlyer === true : true) && !isJunkTitle(r.title ?? "");
});

const flyers = rows.map((r) => {
  const l = labels.get(r.event_id);
  const v: Record<string, string> = {};
  for (const f of ["date", "start time", "end time", "cost", "title", "venue", "address"]) {
    const x = verdicts.get(`${r.event_id}|${f}`);
    if (x) v[f] = x;
  }
  return {
    id: r.event_id,
    label: l ?? null,
    inSeries: r.in_series === "1",
    published: {
      title: r.title ?? "",
      startAt: r.start_local ?? "",
      endAt: r.end_local ?? "",
      cost: r.cost ?? "",
      locationName: r.location_name ?? "",
      address: r.address ?? "",
    },
    reads: Object.fromEntries([...reads].map(([src, m]) => [src, m.get(r.event_id) ?? null])),
    verdicts: v,
    key: existing.get(r.event_id) ?? null,
  };
});

const data = JSON.stringify({ set: setDir.split(/[\\/]/).pop(), sources: [...reads.keys()], flyers }).replace(/</g, "\\u003c");

const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Flyer answer key</title>
<style>
body{font:14px system-ui,sans-serif;margin:0;background:#f6f6f6;color:#222}
header{position:sticky;top:0;background:#fff;border-bottom:1px solid #ddd;padding:10px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;z-index:2}
header button{padding:6px 12px}
.card{display:flex;gap:16px;background:#fff;margin:12px 16px;padding:12px;border:1px solid #ddd;border-radius:8px}
.card.ok{opacity:.75}
.img{flex:0 0 360px}
.img img{width:360px;max-height:640px;object-fit:contain;cursor:zoom-in;border:1px solid #eee}
.fields{flex:1;min-width:0}
.row{display:grid;grid-template-columns:110px 1fr;gap:6px;padding:6px 0;border-top:1px solid #f0f0f0}
.row.diff{background:#fff8e6}
.row input[type=text]{width:100%;box-sizing:border-box;padding:4px}
.opts{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.opts button{font-size:12px;padding:2px 6px;border:1px solid #ccc;background:#fafafa;border-radius:4px;cursor:pointer;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.opts label{font-size:12px;color:#555}
.tag{font-size:12px;padding:2px 6px;border-radius:4px;background:#eee}
.tag.check{background:#ffe2a8}.tag.ok{background:#cdeccd}
.note{font-size:12px;color:#777}
</style></head><body>
<header>
  <strong>Flyer answer key</strong>
  <span id="count"></span>
  <label><input type="checkbox" id="showAll"> Show done flyers too</label>
  <button id="dl">Download key</button>
  <span class="note">Type the value the flyer shows. Leave it empty when the flyer doesn't show it. Tick skip when it can't be scored (e.g. several dates).</span>
</header>
<main id="list"></main>
<script>
const DATA = ${data};
const KEYS = [["title","Title"],["startAt","Start (YYYY-MM-DDTHH:MM or YYYY-MM-DD)"],["endAt","End"],["cost","Cost"],["locationName","Venue"],["address","Address"]];
const norm = (s) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const store = "flyer-key-" + DATA.set;
const saved = JSON.parse(localStorage.getItem(store) || "{}");

function suggest(f) {
  if (f.key) return { fields: { ...f.key.fields }, skip: [...f.key.skip], done: true };
  const l = f.label || {};
  const fields = {}, skip = [];
  let agreed = true;
  const claude = f.reads[DATA.sources[0]] || {};
  for (const [k] of KEYS) {
    const pub = f.published[k] || "";
    const vals = DATA.sources.map((s) => (f.reads[s] || {})[k] || "");
    const all = [pub, ...vals].map(norm);
    const field = k === "startAt" ? "start time" : k === "endAt" ? "end time" : k === "locationName" ? "venue" : k;
    let v = pub;
    if (f.verdicts[field] === "published_wrong" || (k === "startAt" && f.verdicts["date"] === "published_wrong")) v = claude[k] || "";
    else if (vals.length > 1 && vals.every((x) => norm(x) === norm(vals[0])) && norm(vals[0]) !== norm(pub)) v = vals[0];
    if (new Set(all).size > 1) agreed = false;
    fields[k] = v;
  }
  if (l.showsCost === false) fields.cost = "";
  if (l.showsVenue === false) fields.locationName = "";
  if (l.showsAddress === false) fields.address = "";
  if (l.showsEndTime === false) fields.endAt = "";
  if (l.recurring || l.multipleDates || f.inSeries) skip.push("date", "start time", "end time");
  return { fields, skip, done: agreed };
}
const state = Object.fromEntries(DATA.flyers.map((f) => [f.id, saved[f.id] || suggest(f)]));
const persist = () => { localStorage.setItem(store, JSON.stringify(state)); count(); };
function count() {
  const done = Object.values(state).filter((s) => s.done).length;
  document.getElementById("count").textContent = done + " of " + DATA.flyers.length + " done";
}
function render() {
  const showAll = document.getElementById("showAll").checked;
  const list = document.getElementById("list");
  list.innerHTML = "";
  const order = [...DATA.flyers].sort((a, b) => Number(state[a.id].done) - Number(state[b.id].done));
  for (const f of order) {
    const st = state[f.id];
    if (st.done && !showAll) continue;
    const card = document.createElement("div");
    card.className = "card" + (st.done ? " ok" : "");
    const img = document.createElement("div");
    img.className = "img";
    img.innerHTML = '<a href="images/' + f.id + '.png" target="_blank"><img src="images/' + f.id + '.png" loading="lazy"></a><div class="note">' + f.id.slice(0, 8) + '</div>';
    card.appendChild(img);
    const box = document.createElement("div");
    box.className = "fields";
    for (const [k, name] of KEYS) {
      const row = document.createElement("div");
      const opts = [["published", f.published[k] || ""], ...DATA.sources.map((s) => [s, (f.reads[s] || {})[k] || ""])];
      if (new Set(opts.map((o) => norm(o[1]))).size > 1) row.className = "row diff"; else row.className = "row";
      row.innerHTML = "<div><b>" + name + "</b></div>";
      const right = document.createElement("div");
      const input = document.createElement("input");
      input.type = "text"; input.value = st.fields[k] || "";
      input.oninput = () => { st.fields[k] = input.value.trim(); persist(); };
      right.appendChild(input);
      const o = document.createElement("div"); o.className = "opts";
      for (const [src, val] of opts) {
        const b = document.createElement("button");
        b.textContent = src + ": " + (val || "(blank)");
        b.title = val;
        b.onclick = () => { input.value = val; st.fields[k] = val; persist(); };
        o.appendChild(b);
      }
      const skips = k === "startAt" ? ["date", "start time"] : k === "endAt" ? ["end time"] : [];
      for (const sk of skips) {
        const lab = document.createElement("label");
        const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = st.skip.includes(sk);
        cb.onchange = () => { st.skip = cb.checked ? [...new Set([...st.skip, sk])] : st.skip.filter((x) => x !== sk); persist(); };
        lab.append(cb, " skip " + sk);
        o.appendChild(lab);
      }
      right.appendChild(o);
      row.appendChild(right);
      box.appendChild(row);
    }
    const foot = document.createElement("div");
    foot.style.marginTop = "8px";
    const done = document.createElement("label");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.checked = st.done;
    cb.onchange = () => { st.done = cb.checked; persist(); };
    done.append(cb, " Done with this flyer");
    const v = Object.entries(f.verdicts).map(([a, b]) => a + ": " + b).join(", ");
    foot.append(done);
    if (v) { const n = document.createElement("div"); n.className = "note"; n.textContent = "Your review: " + v; foot.append(n); }
    box.appendChild(foot);
    card.appendChild(box);
    list.appendChild(card);
  }
  count();
}
document.getElementById("showAll").onchange = render;
document.getElementById("dl").onclick = () => {
  const lines = DATA.flyers.map((f) => JSON.stringify({ eventId: f.id, fields: state[f.id].fields, skip: state[f.id].skip, checked: state[f.id].done }));
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([lines.join("\\n") + "\\n"], { type: "application/json" }));
  a.download = "key.jsonl"; a.click();
};
render();
</script></body></html>
`;
writeFileSync(`${setDir}/key-review.html`, html);
const pre = flyers.filter((f) => f.key).length;
console.log(`Wrote ${setDir}/key-review.html for ${flyers.length} flyers (${[...reads.keys()].join(", ")})${pre ? `, starting from ${pre} saved answers` : ""}.`);
