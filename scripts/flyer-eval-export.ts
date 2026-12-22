// Runs scripts/flyer-eval-export-all.sql read-only and saves the result as
// eval-data/flyers.csv. Works on Windows and Linux with no psql needed: it
// uses DATABASE_URL from .env.
//
//   npx tsx scripts/flyer-eval-export.ts

import "dotenv/config";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Pool } from "pg";

const sqlPath = process.argv[2] ?? "scripts/flyer-eval-export-all.sql";
const outPath = "eval-data/flyers.csv";

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function main() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set (check .env)");
  const sql = readFileSync(sqlPath, "utf8").replace(/;\s*$/, "");
  const pool = new Pool({ connectionString: process.env.DATABASE_URL });
  const client = await pool.connect();
  try {
    // Read-only: the database refuses any write inside this transaction.
    await client.query("BEGIN TRANSACTION READ ONLY");
    const res = await client.query(sql);
    await client.query("ROLLBACK");
    const header = res.fields.map((f) => f.name);
    mkdirSync("eval-data", { recursive: true });
    writeFileSync(
      outPath,
      [header.join(","), ...res.rows.map((r) => header.map((h) => csvCell(r[h])).join(","))].join("\n") + "\n",
    );
    console.log(`Saved ${res.rows.length} flyers to ${outPath}`);
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
