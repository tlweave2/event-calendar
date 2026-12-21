-- Exports the flyer eval test set: each published event that came from an AI
-- flyer scan, with its flyer image and the values as published (the correct
-- answers). Read-only. Run in the Neon SQL editor and download the result as
-- CSV into eval-data/flyers.csv (that folder is not committed).

SELECT DISTINCT ON (e.id)
  e.id AS event_id,
  e."imageUrl" AS image_url,
  extract(year FROM x."createdAt")::int AS scan_year,
  e."dateOnly" AS date_only,
  CASE WHEN e."dateOnly"
    THEN to_char(e."startAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD')
    ELSE to_char(e."startAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD"T"HH24:MI')
  END AS start_local,
  coalesce(to_char(e."endAt" AT TIME ZONE 'UTC' AT TIME ZONE t.timezone, 'YYYY-MM-DD"T"HH24:MI'), '') AS end_local,
  e.title,
  coalesce(e."locationName", '') AS location_name,
  coalesce(e.address, '') AS address,
  coalesce(e.cost, '') AS cost
FROM flyer_extractions x
JOIN events e ON e.id = x."eventId"
JOIN tenants t ON t.id = x."tenantId"
WHERE e.status = 'APPROVED'
  AND e."imageUrl" IS NOT NULL
ORDER BY e.id, x."createdAt";
