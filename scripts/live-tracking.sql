-- LIVE RIDER TRACKING — new tables (ADDITIVE ONLY, safe to run more than once).
--
-- The app creates these tables by itself the first time a tracking request arrives, exactly like the
-- SMS gateway tables. Run this file only if you would rather create them up front (for example to
-- check the database user has the right to create tables).
--
--   psql "$DATABASE_URL" -f scripts/live-tracking.sql
--
-- Nothing existing is altered or deleted. Positions never go into the main snapshot.
--
--   rider_trackers  one tracking code per rider (only a hash of the code is kept)
--   rider_positions the latest position of each rider
--   rider_trail     the route driven, kept 30 days (see the clean-up at the bottom)

CREATE TABLE IF NOT EXISTS rider_trackers (
  rider_id   text NOT NULL,
  store_id   text NOT NULL,
  code_hash  text NOT NULL,
  created_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  last_seen  timestamptz,
  PRIMARY KEY (rider_id, store_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS rider_trackers_code ON rider_trackers (code_hash);

CREATE TABLE IF NOT EXISTS rider_positions (
  rider_id    text PRIMARY KEY,
  store_id    text NOT NULL,
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  speed_kmh   real,
  bearing     real,
  accuracy    real,
  battery     real,
  recorded_at timestamptz NOT NULL,
  stored_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rider_trail (
  rider_id    text NOT NULL,
  store_id    text NOT NULL,
  recorded_at timestamptz NOT NULL,
  lat         double precision NOT NULL,
  lng         double precision NOT NULL,
  speed_kmh   real,
  PRIMARY KEY (rider_id, recorded_at)
);
CREATE INDEX IF NOT EXISTS rider_trail_age ON rider_trail (recorded_at);

-- Clean-up. The app already deletes trails older than 30 days about once an hour while pings arrive.
-- To do it by hand (for example after switching live tracking off for good):
--
--   DELETE FROM rider_trail WHERE recorded_at < now() - interval '30 days';
--   DELETE FROM rider_positions WHERE recorded_at < now() - interval '30 days';
--
-- To switch a rider's phone off at once without deleting anything, use Team → the rider →
-- "Stop tracking" in the app (it revokes the code). To remove ALL tracking data:
--
--   TRUNCATE rider_trail, rider_positions;
