# Flyer eval with a Claude Code session as the reader

Use this when you'd rather have a Claude Code session read the flyers than
pay for API calls. Claude reads each image itself and writes its answers to a
file, and the eval scores that file the same way it scores API runs.

## Setup (once)

1. `npx tsx scripts/flyer-eval-export.ts` runs `scripts/flyer-eval-export-all.sql`
   read-only with DATABASE_URL from `.env` and saves `eval-data/flyers.csv`.
   (`eval-data/` is not committed: it's customer data.)
2. Install Tesseract (Linux `sudo apt install tesseract-ocr`, Windows
   `winget install UB-Mannheim.TesseractOCR`), then
   `npx tsx scripts/flyer-filter.ts`. This keeps only images with writing on
   them, writes `eval-data/flyers-text.csv`, and saves each kept flyer as
   `eval-data/images/<event_id>.png`. Without Tesseract, `--no-ocr` keeps them all.

## Prompt for the Claude Code session

> For each row of eval-data/flyers-text.csv, open eval-data/images/<event_id>.png
> and read the flyer. Look only at the image, never at the CSV's other columns
> (they hold the answers). Follow the instructions in flyerPrompt() in
> src/lib/flyer-extraction.ts, with the year from the row's scan_year, and
> append one line per flyer to eval-data/claude-reads.jsonl:
> {"eventId": "<event_id>", "fields": {<the JSON that prompt asks for>}}
> Skip the description. Work in batches with subagents if that's faster, and
> skip any event_id already in the file so the job can be resumed.

## Score it

    npx tsx scripts/flyer-eval.ts --csv eval-data/flyers-text.csv \
      --reads eval-data/claude-reads.jsonl --name claude-code

Add `--max-per-calendar 40` to keep the biggest calendar from deciding the
score. Compare with API or local models on the same file, for example
`--run --configs haiku,ollama:qwen2.5vl:7b` (API setups cost money).
