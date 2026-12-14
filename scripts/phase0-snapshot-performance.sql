-- PHASE 0 — Faster snapshot guard (same protections) + version index.
--
-- Run on a COPY of the database first, then production, in a quiet hour:
--   psql "$DATABASE_URL" -f scripts/phase0-snapshot-performance.sql
--
-- What changes compared with scripts/protect-snapshots.sql:
-- 1. The "no record may be removed" check used a nested loop: every old row was
--    searched for in the whole new array (17k products => ~290 million
--    comparisons per upload). It now compares (field, id) sets with EXCEPT,
--    which PostgreSQL does by hashing — same rule, linear time.
-- 2. Each version was written twice per upload (OLD and NEW). Only NEW is
--    written now; OLD is written only if that revision has no saved version.
-- 3. An index on (key, revision) keeps version lookups and the check above fast.
-- Nothing is deleted. Deletion of snapshots stays blocked. Revisions must still
-- advance by exactly one.

BEGIN;

CREATE INDEX IF NOT EXISTS idx_app_snapshot_versions_key_revision
  ON app_snapshot_versions (key, revision);

CREATE OR REPLACE FUNCTION bitepay_guard_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  incoming jsonb;
  previous jsonb;
  missing_field text;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Data protection: snapshots cannot be deleted'; END IF;
  incoming := NEW.payload::jsonb;
  IF jsonb_typeof(incoming) <> 'object' THEN RAISE EXCEPTION 'Invalid snapshot'; END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.revision <> OLD.revision + 1 THEN RAISE EXCEPTION 'Data protection: stale snapshot revision'; END IF;
    previous := OLD.payload::jsonb;

    -- Every (field, id) in the old snapshot must still exist in the new one.
    SELECT o.field INTO missing_field FROM (
      SELECT f.key AS field, r.value->'id' AS id
      FROM jsonb_each(previous) f
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(f.value) = 'array' THEN f.value ELSE '[]'::jsonb END) r
      WHERE jsonb_typeof(r.value) = 'object' AND r.value ? 'id'
      EXCEPT
      SELECT f.key, r.value->'id'
      FROM jsonb_each(incoming) f
      CROSS JOIN LATERAL jsonb_array_elements(CASE WHEN jsonb_typeof(f.value) = 'array' THEN f.value ELSE '[]'::jsonb END) r
      WHERE jsonb_typeof(r.value) = 'object' AND r.value ? 'id'
    ) o LIMIT 1;
    IF missing_field IS NOT NULL THEN
      RAISE EXCEPTION 'Data protection: % records cannot be removed', missing_field;
    END IF;

    IF jsonb_typeof(previous->'treasuries') = 'object' THEN
      IF NOT COALESCE(jsonb_typeof(incoming->'treasuries') = 'object'
                      AND (incoming->'treasuries') ?& ARRAY(SELECT jsonb_object_keys(previous->'treasuries')), false) THEN
        RAISE EXCEPTION 'Data protection: treasury records cannot be removed';
      END IF;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM app_snapshot_versions WHERE key = OLD.key AND revision = OLD.revision) THEN
      INSERT INTO app_snapshot_versions(key, revision, payload) VALUES (OLD.key, OLD.revision, OLD.payload);
    END IF;
  END IF;

  INSERT INTO app_snapshot_versions(key, revision, payload) VALUES (NEW.key, NEW.revision, NEW.payload);
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS bitepay_snapshot_guard ON app_snapshots;
CREATE TRIGGER bitepay_snapshot_guard BEFORE INSERT OR UPDATE OR DELETE ON app_snapshots
FOR EACH ROW EXECUTE FUNCTION bitepay_guard_snapshot();

COMMIT;

-- Check afterwards (read-only):
--   SELECT count(*) AS versions, pg_size_pretty(pg_total_relation_size('app_snapshot_versions')) AS size FROM app_snapshot_versions;
