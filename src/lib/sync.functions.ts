/**
 * Snapshot synchronisation between the client store and Postgres.
 *
 * The app keeps its working set in memory (and mirrors it to localStorage so
 * it survives reloads and offline usage). Whenever the device is online the
 * snapshot is pushed to Postgres; on boot it is pulled back. Conflicts are
 * resolved last-write-wins using the client `revision` counter.
 *
 * Downloads are scoped: a device receives only its own business (see
 * snapshot-scope) with passwords/PINs replaced by hash markers, and an
 * unchanged view answers "not modified" instead of resending the data.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getRequest } from "@tanstack/react-start/server";
import { isLocalSyncHost, scopedSnapshotUpdate } from "@/lib/snapshot-safety";
import { clientView, overlayDelta, type Viewer, type SnapshotData } from "@/lib/snapshot-scope";
import type { Sql, TransactionSql } from "postgres";

type Session = { uid: string; role: string };

/** The stores a signed-in person belongs to, from the snapshot or the registered-account table. */
export async function viewerFor(snapshot: SnapshotData, session: Session | null, sql: Sql | TransactionSql): Promise<Viewer> {
  if (!session) return null;
  if (session.role === "super_admin") return { role: "super_admin", uid: session.uid };
  const profiles = Array.isArray(snapshot.profiles) ? snapshot.profiles as { id: string; disabled?: boolean; store_id?: string; memberships?: { store_id: string }[] }[] : [];
  let profile: { store_id?: string; memberships?: { store_id: string }[] } | undefined = profiles.find((p) => p.id === session.uid && !p.disabled);
  if (!profile) {
    const [registered] = await sql`select home_store_id from profiles where id::text=${session.uid} and is_disabled=false`.catch(() => []);
    if (registered) profile = { store_id: registered.home_store_id ?? undefined, memberships: [] };
  }
  if (!profile) return null;
  const storeIds = new Set<string>();
  if (profile.store_id) storeIds.add(profile.store_id);
  for (const m of profile.memberships ?? []) storeIds.add(m.store_id);
  return { role: session.role === "customer" ? "customer" : "staff", uid: session.uid, storeIds };
}

/**
 * Response body for a view: "not modified", a change set from the view the
 * device holds (etag), or the whole view. Views come from the memory cache.
 */
async function respondWithView(entry: NonNullable<Awaited<ReturnType<typeof loadEntry>>>, viewer: Viewer, heldEtag: string | undefined, acceptDelta: boolean) {
  const { viewFor, deltaSince } = await import("@/lib/snapshot-cache.server");
  const view = viewFor(entry, viewer);
  if (heldEtag && heldEtag === view.etag) return { notModified: true as const, payload: null, delta: null, etag: view.etag };
  const delta = deltaSince(viewer, view, acceptDelta ? heldEtag : undefined);
  if (delta) return { notModified: false as const, payload: null, delta: JSON.stringify(delta), etag: view.etag };
  return { notModified: false as const, payload: view.payload, delta: null, etag: view.etag };
}

/** The decoded snapshot for the current revision, from memory when unchanged. */
export async function loadEntry(sql: Sql | TransactionSql, key: string) {
  const { cachedSnapshot, rememberSnapshot } = await import("@/lib/snapshot-cache.server");
  const [head] = await sql<{ revision: number; updated_at: Date }[]>`select revision, updated_at from app_snapshots where key = ${key} limit 1`;
  if (!head) return null;
  const hit = cachedSnapshot(key, Number(head.revision), head.updated_at.toISOString());
  if (hit) return hit;
  const [row] = await sql<{ revision: number; payload: string; updated_at: Date }[]>`select revision, payload, updated_at from app_snapshots where key = ${key} limit 1`;
  if (!row) return null;
  return rememberSnapshot(key, Number(row.revision), row.updated_at.toISOString(), JSON.parse(String(row.payload)) as SnapshotData);
}

const PushInput = z.object({
  key: z.string().min(1).max(120),
  revision: z.number().int().nonnegative(),
  baseRevision: z.number().int().nonnegative(),
  payload: z.string().max(20_000_000),
  /** true = payload holds only added/edited rows (see overlayDelta). */
  delta: z.boolean().optional(),
  /** false = do not send the updated view back (middle pieces of a split upload). */
  view: z.boolean().optional(),
  /** View the device holds; lets the reply be a change set instead of the whole view. */
  etag: z.string().max(80).optional(),
  /** true = the device can unpack gzip, so a big reply may come packed (see sync-pack). */
  gzip: z.boolean().optional(),
});
type PushInputT = z.infer<typeof PushInput>;

const PullInput = z.object({ key: z.string().min(1).max(120), etag: z.string().max(80).optional(), acceptDelta: z.boolean().optional(), gzip: z.boolean().optional() });
type PullInputT = z.infer<typeof PullInput>;

export const pushSnapshot = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown): PushInputT => PushInput.parse(raw))
  .handler(async ({ data }) => {
    if (isLocalSyncHost(new URL(getRequest().url).host)) throw new Error("Local testing cannot upload to shared customer data");
    if (data.key !== "global") throw new Error("Invalid sync key");
    const { readSessionCookie } = await import("@/lib/auth/session.server");
    const session = readSessionCookie();
    if (!session) throw new Error("Sign in again before uploading changes");
    const { getSql } = await import("@/lib/db.server");
    const { ensureSnapshotTable, withRetry } = await import("@/lib/sync.server");
    const sql = getSql();
    await ensureSnapshotTable(sql);

    // Phase 5 mirror of switched-on stores runs after the upload commits (never blocks a sale).
    let mirror: { saved: SnapshotData; uploaded: SnapshotData; storeIds: Set<string> } | null = null;
    const result = await withRetry(() => sql.begin(async (tx) => {
      mirror = null;
      // Lock the row, then reuse the decoded copy from memory when it is this exact revision (rules never modify it in place).
      const [current] = await tx`select revision, updated_at from app_snapshots where key = ${data.key} for update`;
      if (!current || Number(current.revision) !== data.baseRevision) return { ok: false as const, stale: true as const, revision: Number(current?.revision ?? 0), updated_at: current?.updated_at?.toISOString() ?? null };
      const { cachedSnapshot } = await import("@/lib/snapshot-cache.server");
      const hit = cachedSnapshot(data.key, Number(current.revision), current.updated_at.toISOString());
      const previous = hit ? hit.snapshot : JSON.parse(String((await tx`select payload from app_snapshots where key = ${data.key}`)[0].payload));
      const uploaded = data.delta ? overlayDelta(previous, JSON.parse(data.payload)) : JSON.parse(data.payload);
      if (session.role === "super_admin") {
        const { adminSnapshotUpdate } = await import("@/lib/snapshot-safety");
        const saved = adminSnapshotUpdate(previous, uploaded);
        const revision = Number(current.revision) + 1;
        const [row] = await tx`update app_snapshots set revision=${revision}, payload=${JSON.stringify(saved)}, updated_at=now() where key=${data.key} returning updated_at`;
        const { rememberSnapshot } = await import("@/lib/snapshot-cache.server");
        const entry = rememberSnapshot(data.key, revision, row.updated_at.toISOString(), saved);
        if (data.view === false) return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: null, delta: null, etag: null };
        const view = await respondWithView(entry, { role: "super_admin", uid: session.uid }, data.etag, true);
        return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: view.payload, delta: view.delta, etag: view.etag };
      }
      let profile = previous.profiles?.find((p: { id: string; disabled?: boolean }) => p.id === session.uid && !p.disabled);
      if (!profile) {
        const [registered] = await tx`select id, home_store_id, staff_role from profiles where id::text=${session.uid} and is_disabled=false`;
        if (registered) profile = { id: registered.id, store_id: registered.home_store_id, memberships: [] };
      }
      if (!profile) throw new Error("Account is unavailable; please sign in again");
      const storeIds = new Set<string>();
      if (profile.store_id) storeIds.add(profile.store_id);
      for (const m of profile.memberships ?? []) storeIds.add(m.store_id);
      const scoped = scopedSnapshotUpdate(previous, uploaded, session.uid, storeIds, session.role);
      // Gateway-verified top-ups are credited from server evidence, never from customer uploads.
      const { applyGatewayCredits, loadPaidTopups } = await import("@/lib/gateway-credits");
      const paid = await loadPaidTopups(tx).catch(() => []);
      const saved = applyGatewayCredits(scoped, paid).snapshot;
      const revision = Number(current.revision) + 1;
      const [row] = await tx`update app_snapshots set revision=${revision}, payload=${JSON.stringify(saved)}, updated_at=now() where key=${data.key} returning updated_at`;
      const { rememberSnapshot } = await import("@/lib/snapshot-cache.server");
      // Keyed by revision + this transaction's timestamp, so a rolled-back write can never be served.
      const entry = rememberSnapshot(data.key, revision, row.updated_at.toISOString(), saved);
      mirror = { saved, uploaded: data.delta ? JSON.parse(data.payload) : uploaded, storeIds };
      if (data.view === false) return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: null, delta: null, etag: null };
      const view = await respondWithView(entry, await viewerFor(saved, session, tx), data.etag, true);
      return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: view.payload, delta: view.delta, etag: view.etag };
    }));
    const job = mirror as { saved: SnapshotData; uploaded: SnapshotData; storeIds: Set<string> } | null;
    const { packAnswer } = await import("@/lib/sync-pack.server");
    if (result.ok && job) {
      void import("@/lib/catalog-mirror.server")
        .then(({ mirrorUpload }) => mirrorUpload(sql, job.saved, job.uploaded, job.storeIds))
        .catch((e) => console.error("[catalog-mirror] skipped:", e instanceof Error ? e.message : e));
    }
    // Compressing happens here, after the row lock is released, so other phones are never kept waiting for it.
    return packAnswer(result, data.gzip);
  });

export const pullSnapshot = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown): PullInputT => PullInput.parse(raw))
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db.server");
    const { ensureSnapshotTable, withRetry } = await import("@/lib/sync.server");
    const { readSessionCookie } = await import("@/lib/auth/session.server");
    const sql = getSql();
    await ensureSnapshotTable(sql);

    const entry = await withRetry(() => loadEntry(sql, data.key));
    if (!entry) return { ok: true as const, found: false as const };
    // Signed-out devices see only the store directory; nobody receives another business's records or any plain password/PIN.
    const view = await respondWithView(entry, await viewerFor(entry.snapshot, readSessionCookie(), sql), data.etag, !!data.acceptDelta);
    const { packAnswer } = await import("@/lib/sync-pack.server");
    return packAnswer({ ok: true as const, found: true as const, revision: entry.revision, updated_at: entry.updatedAt, ...view }, data.gzip);
  });
