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

## Label pass (separate from the reading)

The OCR filter is strict (it kept 125 of 456 in the first run), and logos,
recurring "every Tuesday" flyers and multi-date flyers can't be scored on a
single published date. So label each image in a separate pass, by a session
or subagent that never sees the reads:

> For each image in eval-data/images, write one line to eval-data/labels.jsonl:
> {"eventId": "<file name without .png>", "isFlyer": <true if the image shows
> any event detail in text, like a name, date, time, place or price; false
> only for a photo, logo or graphic with no such text>, "showsDate": <a
> specific date is printed>, "showsTime": <a start time is printed>,
> "showsEndTime": <an end time is printed>, "showsCost": <a price, "free" or
> admission is printed>, "showsVenue": <a venue or place name is printed>,
> "showsAddress": <a street address is printed>, "recurring": <it says every
> week/month instead of one date>, "multipleDates": <it lists more than one
> date>}. Look only at the image.

To use every image, run the filter with `--no-ocr`, then the label pass, then
the reading prompt above (it skips flyers already read).

## Score it

    npx tsx scripts/flyer-eval.ts --csv eval-data/flyers-text.csv \
      --reads eval-data/claude-reads.jsonl --name claude-code \
      --labels eval-data/labels.jsonl

The second table, the clean score, counts each field only on flyers that can
answer it: no junk test rows, no non-flyers, no recurring or multi-date flyers
for the date, and no times stored wrong by the old time-zone bug. Without
--labels it falls back to the CSV's series and OCR flags.

Add `--max-per-calendar 40` to keep the biggest calendar from deciding the
score. Compare with API or local models on the same file, for example
`--run --configs haiku,ollama:qwen2.5vl:7b` (API setups cost money).

## Save it as a fixed set

Once the labels and reads are done, freeze the set so every later run is
scored on the same flyers, with the time-zone fixes built in:

    npx tsx scripts/flyer-set-freeze.ts --name flyers-v1 \
      --fix-times-from eval-data/claude-reads.jsonl

This writes eval-data/sets/flyers-v1 (answers, labels, image copies and a
manifest with each image's hash and every time fix). A set never changes: a
new version gets a new name. Score any run against it with `--set`:

    npx tsx scripts/flyer-eval.ts --set eval-data/sets/flyers-v1 \
      --reads eval-data/claude-reads.jsonl --name claude-code
    npx tsx scripts/flyer-eval.ts --set eval-data/sets/flyers-v1 --run \
      --configs ollama:qwen2.5vl:7b

Keep it off GitHub (eval-data is ignored): it's organizers' data. Back it up
somewhere private.

## Hand-checked answer key

Published values were edited by organizers who started from the AI's guess,
so the fairest score is against what each flyer actually says.

1. Build the review page (it suggests an answer for each field from the
   published value, each model's read and your review verdicts):

       npx tsx scripts/flyer-key-build.ts --set eval-data/sets/flyers-v3 \
         --reads claude=eval-data/claude-reads.jsonl --results eval-results/<qwen run>.json \
         --review eval-data/review-v3.jsonl

2. Open eval-data/sets/flyers-v3/key-review.html. Flyers where everything
   agrees are already marked done; check the rest, press "Download key" and
   move key.jsonl into eval-data/sets/flyers-v3/.
3. Score every model against it, with wrong and made-up answers counted apart
   from blanks:

       npx tsx scripts/flyer-key-score.ts --set eval-data/sets/flyers-v3 \
         --reads claude=eval-data/claude-reads.jsonl --results eval-results/<qwen run>.json --show-wrong 20
