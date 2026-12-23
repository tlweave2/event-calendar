// Loads model reads for the key tools: a reads file (one {"eventId", "fields"}
// per line) or an eval-results JSON from flyer-eval.ts (one source per setup).
import { readFileSync } from "node:fs";

export type Reads = Map<string, Map<string, Record<string, unknown>>>; // source -> eventId -> fields

export function loadReads(readSpecs: string[], resultFiles: string[]): Reads {
  const out: Reads = new Map();
  for (const spec of readSpecs) {
    const i = spec.indexOf("=");
    const [name, path] = i > 0 ? [spec.slice(0, i), spec.slice(i + 1)] : ["claude", spec];
    const m = new Map<string, Record<string, unknown>>();
    for (const line of readFileSync(path, "utf8").split("\n")) {
      if (!line.trim()) continue;
      const r = JSON.parse(line) as { eventId: string; fields: Record<string, unknown> };
      m.set(r.eventId, r.fields);
    }
    out.set(name, m);
  }
  for (const file of resultFiles) {
    const data = JSON.parse(readFileSync(file, "utf8")) as {
      results: { eventId: string; config: string; fields?: Record<string, unknown> }[];
    };
    for (const r of data.results) {
      if (!r.fields) continue;
      if (!out.has(r.config)) out.set(r.config, new Map());
      out.get(r.config)!.set(r.eventId, r.fields);
    }
  }
  return out;
}

export function multiFlag(args: string[], name: string): string[] {
  const out: string[] = [];
  args.forEach((a, i) => {
    if (a === name && args[i + 1]) out.push(args[i + 1]);
  });
  return out;
}
