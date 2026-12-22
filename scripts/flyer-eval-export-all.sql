-- Wider flyer eval test set: every published event with an image (one row per
-- distinct image), not only the ones scanned since scan logging began on
-- Dec 21, 2026. The published values are the correct answers. Read-only.
-- Run in the Neon SQL editor and download as eval-data/flyers.csv (that folder
-- is not committed: it's customer data).
--
-- Extra columns let the eval set aside stored-data problems:
--   offset_min      the calendar's UTC offset at the event's start, in minutes
--   after_fix       created after the Dec 20, 2026 time-zone fix
--   edited_pre_fix  edited in the admin before that fix (each save moved the time)
--   bulk_dec20      touched by the bulk edit on Dec 20, 2026 23:00 UTC

WITH img AS (
  SELECT DISTINCT ON (e."imageUrl") e.*, t.timezone AS tz, t.slug
  FROM events e JOIN tenants t ON t.id = e."tenantId"
  WHERE e.status = 'APPROVED' AND e."imageUrl" IS NOT NULL
  ORDER BY e."imageUrl", e."createdAt"
)
SELECT
  i.id AS event_id,
  i."imageUrl" AS image_url,
  extract(year FROM i."createdAt")::int AS scan_year,
  CASE WHEN i."dateOnly"
    THEN to_char(i."startAt" AT TIME ZONE 'UTC' AT TIME ZONE i.tz, 'YYYY-MM-DD')
    ELSE to_char(i."startAt" AT TIME ZONE 'UTC' AT TIME ZONE i.tz, 'YYYY-MM-DD"T"HH24:MI')
  END AS start_local,
  coalesce(to_char(i."endAt" AT TIME ZONE 'UTC' AT TIME ZONE i.tz, 'YYYY-MM-DD"T"HH24:MI'), '') AS end_local,
  i.title,
  coalesce(i."locationName", '') AS location_name,
  coalesce(i.address, '') AS address,
  coalesce(i.cost, '') AS cost,
  i.slug AS tenant,
  (extract(epoch FROM (i."startAt" AT TIME ZONE 'UTC' AT TIME ZONE i.tz) - i."startAt") / 60)::int AS offset_min,
  (i."createdAt" >= '2026-12-20 17:07:29+00')::int AS after_fix,
  (coalesce(i."submitterEmail", '') <> '')::int AS public_submit,
  EXISTS (SELECT 1 FROM audit_logs a WHERE a."eventId" = i.id AND a.action = 'event.edited'
          AND a."createdAt" < '2026-12-20 17:07:29+00')::int AS edited_pre_fix,
  EXISTS (SELECT 1 FROM audit_logs a WHERE a."eventId" = i.id AND a.action = 'event.edited'
          AND a."createdAt" BETWEEN '2026-12-20 23:00' AND '2026-12-21 00:00')::int AS bulk_dec20,
  (i."seriesId" IS NOT NULL)::int AS in_series
FROM img i
ORDER BY i."createdAt";
