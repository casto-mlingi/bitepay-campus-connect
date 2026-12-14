-- OPTIONAL — shrink app_snapshot_versions. THIS DELETES OLD BACKUP COPIES.
--
-- Every saved version is a full copy of all stores' data, so this table can
-- grow to many gigabytes. Recovery (scripts/recover-snapshot.ts) reads these
-- versions, so only run this after:
--   1. a full database backup you have tested restoring (pg_dump), and
--   2. the owner agreeing to the retention rule below.
--
-- Rule kept by this script (change the two numbers if you want more):
--   * every version from the last 7 days, and
--   * the last version of each day for the last 180 days.
-- Older versions, and extra same-day versions older than 7 days, are removed.
--
-- Step 1 — preview only (safe, changes nothing):
WITH ranked AS (
  SELECT id, saved_at,
         row_number() OVER (PARTITION BY key, date_trunc('day', saved_at) ORDER BY revision DESC, id DESC) AS day_rank
  FROM app_snapshot_versions
)
SELECT count(*) AS versions_that_would_be_removed
FROM ranked
WHERE saved_at < now() - interval '7 days'
  AND (day_rank > 1 OR saved_at < now() - interval '180 days');

-- Step 2 — remove (uncomment only after the backup and the owner's approval):
-- BEGIN;
-- WITH ranked AS (
--   SELECT id, saved_at,
--          row_number() OVER (PARTITION BY key, date_trunc('day', saved_at) ORDER BY revision DESC, id DESC) AS day_rank
--   FROM app_snapshot_versions
-- )
-- DELETE FROM app_snapshot_versions v USING ranked r
-- WHERE v.id = r.id
--   AND r.saved_at < now() - interval '7 days'
--   AND (r.day_rank > 1 OR r.saved_at < now() - interval '180 days');
-- COMMIT;
-- VACUUM (ANALYZE) app_snapshot_versions;  -- run outside the transaction to release space
