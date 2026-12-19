# BitePay database run-book (production)

Who runs this: the owner, in Coolify. BitePay staff phones keep working during every step.
Do the steps in order. Each step says whether it can be undone.

## Before anything: a backup you have tested

1. Coolify → the **bitepaydata** database → **Backups** → *Backup now*.
2. Download it and restore it into a **new, empty** database once (Coolify → New resource → PostgreSQL → Import). Open the app against that copy or count rows in it. A backup you have never restored is not a backup yet.
3. Write down the date of that backup.

Where to type the commands:

* **SQL files (`.sql`)**: Coolify → bitepaydata → **Terminal**, then `psql -U postgres -d postgres` (use the database name and user shown on the database page). Paste the contents of the file, or copy the file in and run `\i file.sql`.
* **TypeScript scripts (`.ts`)**: the app container has no scripts in it. Run them from the server: Coolify → Servers → your server → **Terminal**:

  ```sh
  git clone https://github.com/casto-mlingi/bitepay-campus-connect /root/bitepay-tools   # once; later: cd /root/bitepay-tools && git pull
  docker run --rm -it --network coolify -v /root/bitepay-tools:/app -w /app \
    -e DATABASE_URL='postgres://USER:PASSWORD@DB-CONTAINER-NAME:5432/postgres' \
    oven/bun:1 sh -c "bun install --frozen-lockfile >/dev/null && bun scripts/NAME.ts ARGS"
  ```

  Copy `DATABASE_URL` from the database page (the **internal** URL). Use the network name the database shows if it is not `coolify`.

## Step 1 — faster save guard (if not done yet)

`scripts/phase0-snapshot-performance.sql`. It speeds up every save at 17k+ products, adds the version index, and keeps the same protections. Run it in a quiet hour. It can be undone by re-running `scripts/protect-snapshots.sql`.

Check: saving a sale on a phone should feel instant. Nothing is deleted.

## Step 2 — hash old plain passwords and PINs

`scripts/rehash-secrets.sql`.

1. Run the file as it is: it only shows how many plain values exist per field.
2. If any are shown: remove the `/*` and `*/` lines around Step 2 in the file and run it again.
3. Run the unchanged file once more: it should show nothing.

Everyone logs in with the same password and PIN as before. This cannot be undone, and does not need to be.

## Step 3 — new catalog tables (additive)

1. `scripts/phase2-normalized-catalog.sql`
2. `scripts/phase5-store-switch.sql`

They only add new tables; the app does not use them yet. Safe to run twice.

## Step 4 — mirror pilot (a test store first, then Asante)

With the TypeScript command above:

1. `bun scripts/catalog-mirror.ts status`
2. `bun scripts/catalog-mirror.ts enable <test-store-id> "pilot"`
3. Every day for 7 days: `bun scripts/catalog-mirror.ts reconcile <test-store-id>` → it should say the tables match.
4. Only after 7 matching days: do the same for Asante (`enable`, then `reconcile` daily for 7 days).

Undo at any time: `bun scripts/catalog-mirror.ts disable <store-id>` (the tables stay; the app is not affected either way).

## Step 5 (optional) — shrink old backup copies

`scripts/snapshot-versions-retention.sql`. **This deletes old copies** that recovery uses. Only do it:

* after the tested backup above, and
* if you agree with the rule in the file (keep every version from the last 7 days and one per day for 180 days).

Run the preview part first and read the numbers. Then uncomment the delete part. This cannot be undone except from the backup.

## After deploying a new version

Coolify → BitePay app → **Redeploy**. Then open the app on one phone and check the green "Synced" badge.

## Local load test (developer only)

`.hooktest/load100k.mts` (not in the image) seeds 100,000 products and 20,000 sales in a local Postgres and times each step. Results on 19 Dec 2026, 2 CPU cores:

| Step | Time |
|---|---|
| Data size | 32.7 MB (1.2 MB compressed) |
| Save whole snapshot to Postgres | 330 ms |
| Read and decode it | 220 ms |
| Staff view | 12 ms |
| Stock for 100k items | 65 ms |
| Public shop first page (cold / warm) | 166 / 71 ms |
| Public shop search or barcode | 30–35 ms |
| Device finds 1 changed price | 9 ms, sends 198 bytes |
| Server merges that change | 21 ms |
| One online order under the lock | ~670 ms |

Conclusion: reading, searching and the shop page are fine at 100k items. The slow part is that every write saves the whole 33 MB snapshot (~0.7 s per order, and writes wait for each other). The catalog tables in Steps 3–4 are the fix for that; at Asante's ~17k products it is ~6× smaller and fine.
