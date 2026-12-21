-- AI flyer reading accuracy: compares what the AI read from each flyer with
-- the event as published (after any fixes by the submitter or an admin).
-- Read-only. Run in the Neon SQL editor.
--
-- One row per field: how many scans got it right, out of how many had a value
-- either way. Titles are compared case- and space-insensitively.

WITH pairs AS (
  SELECT
    x.model,
    x.fields,
    e."dateOnly",
    CASE WHEN e."dateOnly"
      THEN to_char(e."startAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD')
      ELSE to_char(e."startAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD"T"HH24:MI')
    END AS start_local,
    coalesce(to_char(e."endAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD"T"HH24:MI'), '') AS end_local,
    e.title, e."locationName", e.address, e.cost, e."ticketUrl"
  FROM flyer_extractions x
  JOIN events e ON e.id = x."eventId"
  JOIN tenants t ON t.id = x."tenantId"
  WHERE x.fields IS NOT NULL
    AND e.status = 'APPROVED'
),
checks AS (
  SELECT model, 'date' AS field,
         left(fields->>'startAt', 10) = left(start_local, 10) AS ok FROM pairs
  UNION ALL
  SELECT model, 'start time',
         coalesce(fields->>'startAt', '') = start_local FROM pairs
  UNION ALL
  SELECT model, 'end time',
         coalesce(fields->>'endAt', '') = end_local FROM pairs
  UNION ALL
  SELECT model, 'title',
         lower(regexp_replace(coalesce(fields->>'title', ''), '\s+', ' ', 'g'))
           = lower(regexp_replace(coalesce(title, ''), '\s+', ' ', 'g')) FROM pairs
  UNION ALL
  SELECT model, 'venue',
         lower(trim(coalesce(fields->>'locationName', ''))) = lower(trim(coalesce("locationName", ''))) FROM pairs
  UNION ALL
  SELECT model, 'address',
         lower(trim(coalesce(fields->>'address', ''))) = lower(trim(coalesce(address, ''))) FROM pairs
  UNION ALL
  SELECT model, 'cost',
         lower(trim(coalesce(fields->>'cost', ''))) = lower(trim(coalesce(cost, ''))) FROM pairs
)
SELECT model, field,
       count(*) FILTER (WHERE ok) AS correct,
       count(*) AS total,
       round(100.0 * count(*) FILTER (WHERE ok) / nullif(count(*), 0), 1) AS pct
FROM checks
GROUP BY model, field
ORDER BY model, field;

-- Cost, speed and failure rate per model:
-- SELECT model, count(*) AS scans,
--        count(*) FILTER (WHERE error IS NOT NULL) AS failed,
--        round(avg("inputTokens")) AS avg_in, round(avg("outputTokens")) AS avg_out,
--        round(avg("latencyMs")) AS avg_ms,
--        count("eventId") AS published
-- FROM flyer_extractions GROUP BY model;
