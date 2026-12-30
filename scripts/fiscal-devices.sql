-- Fiscal machines (EFD): the tables BytePay creates by itself the first time they are needed.
-- Running this file first is optional; running it again is harmless.
-- psql "$DATABASE_URL" -f scripts/fiscal-devices.sql
create table if not exists fiscal_devices (
  id text primary key,
  store_id text not null,
  label text not null,
  brand text not null default '',
  model text not null default '',
  serial text not null default '',
  mode text not null default 'bridge',
  enabled boolean not null default true,
  config jsonb not null default '{}'::jsonb,
  key_hash text,
  key_created_at timestamptz,
  last_seen timestamptz,
  bridge_version text,
  bridge_driver text,
  created_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  retired_at timestamptz
);
create index if not exists fiscal_devices_store on fiscal_devices (store_id);
create unique index if not exists fiscal_devices_key on fiscal_devices (key_hash) where key_hash is not null;

create table if not exists fiscal_jobs (
  id text primary key,
  store_id text not null,
  device_id text not null,
  kind text not null,
  ref text not null,
  payload jsonb not null,
  status text not null default 'queued',
  attempts int not null default 0,
  lease_until timestamptz,
  started_at timestamptz,
  fiscal_no text,
  fiscal_code text,
  verify_url text,
  device_serial text,
  z_no text,
  source text not null default 'bridge',
  error text,
  created_by text,
  resolved_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  done_at timestamptz,
  unique (device_id, kind, ref)
);
create index if not exists fiscal_jobs_open on fiscal_jobs (device_id, created_at) where status in ('queued','sending');
create index if not exists fiscal_jobs_store_ref on fiscal_jobs (store_id, ref);
create index if not exists fiscal_jobs_store_status on fiscal_jobs (store_id, status);
-- Fiscal receipts are tax records: nothing here is ever pruned by BytePay.
