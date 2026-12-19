-- One-time clean-up: hash any password / PIN still stored in plain text in the shared records.
-- Same result as scripts/rehash-secrets.ts, but runs with psql in the database container
-- (the app container has no scripts). Logins keep working; nobody has to reset anything.
-- Prints counts only.
--
-- Step 1 — preview (changes nothing):
select f as field, count(*) as plain_values
from app_snapshots s, jsonb_array_elements(s.payload::jsonb->'profiles') p,
     unnest(array['password','staff_pin','wallet_pin','default_password']) f
where s.key = 'global' and coalesce(p->>f, '') <> '' and left(p->>f, 3) <> 'h1:'
group by f;

-- Step 2 — apply (run after a backup). Uncomment the block below and run the file again.
/*
begin;
select revision from app_snapshots where key = 'global' for update;
update app_snapshots s set
  payload = jsonb_set(s.payload::jsonb, '{profiles}', (
    select coalesce(jsonb_agg(
      (select p || coalesce(jsonb_object_agg(f, 'h1:' || encode(sha256(convert_to('bitepay:' || (p->>'id') || ':' || f || ':' || (p->>f), 'UTF8')), 'hex')), '{}'::jsonb)
         from unnest(array['password','staff_pin','wallet_pin','default_password']) f
        where coalesce(p->>f, '') <> '' and left(p->>f, 3) <> 'h1:')
      order by ord), '[]'::jsonb)
    from jsonb_array_elements(s.payload::jsonb->'profiles') with ordinality as t(p, ord)
  ))::text,
  revision = s.revision + 1,
  updated_at = now()
where s.key = 'global'
  and exists (select 1 from jsonb_array_elements(s.payload::jsonb->'profiles') p, unnest(array['password','staff_pin','wallet_pin','default_password']) f
              where coalesce(p->>f, '') <> '' and left(p->>f, 3) <> 'h1:');
commit;
*/
