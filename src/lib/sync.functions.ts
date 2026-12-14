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
async function viewerFor(snapshot: SnapshotData, session: Session | null, sql: Sql | TransactionSql): Promise<Viewer> {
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

async function viewPayload(snapshot: SnapshotData, viewer: Viewer) {
  const payload = JSON.stringify(clientView(snapshot, viewer));
  const { createHash } = await import("node:crypto");
  return { payload, etag: createHash("sha256").update(payload).digest("base64url").slice(0, 32) };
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
});
type PushInputT = z.infer<typeof PushInput>;

const PullInput = z.object({ key: z.string().min(1).max(120), etag: z.string().max(80).optional() });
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

    return withRetry(() => sql.begin(async (tx) => {
      const [current] = await tx`select revision, payload, updated_at from app_snapshots where key = ${data.key} for update`;
      if (!current || Number(current.revision) !== data.baseRevision) return { ok: false as const, stale: true as const, revision: Number(current?.revision ?? 0), updated_at: current?.updated_at?.toISOString() ?? null };
      const previous = JSON.parse(String(current.payload));
      const uploaded = data.delta ? overlayDelta(previous, JSON.parse(data.payload)) : JSON.parse(data.payload);
      if (session.role === "super_admin") {
        const { adminSnapshotUpdate } = await import("@/lib/snapshot-safety");
        const saved = adminSnapshotUpdate(previous, uploaded);
        const revision = Number(current.revision) + 1;
        const [row] = await tx`update app_snapshots set revision=${revision}, payload=${JSON.stringify(saved)}, updated_at=now() where key=${data.key} returning updated_at`;
        if (data.view === false) return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: null, etag: null };
        const view = await viewPayload(saved, { role: "super_admin", uid: session.uid });
        return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: view.payload, etag: view.etag };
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
      if (data.view === false) return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: null, etag: null };
      const view = await viewPayload(saved, await viewerFor(saved, session, tx));
      return { ok: true as const, stale: false as const, revision, updated_at: row.updated_at.toISOString(), payload: view.payload, etag: view.etag };
    }));
  });

export const pullSnapshot = createServerFn({ method: "POST" })
  .inputValidator((raw: unknown): PullInputT => PullInput.parse(raw))
  .handler(async ({ data }) => {
    const { getSql } = await import("@/lib/db.server");
    const { ensureSnapshotTable, withRetry } = await import("@/lib/sync.server");
    const { readSessionCookie } = await import("@/lib/auth/session.server");
    const sql = getSql();
    await ensureSnapshotTable(sql);

    const [row] = await withRetry(() => sql<{ revision: number; payload: string; updated_at: Date }[]>`
      select revision, payload, updated_at from app_snapshots where key = ${data.key} limit 1
    `);
    if (!row) return { ok: true as const, found: false as const };
    const snapshot = JSON.parse(String(row.payload)) as SnapshotData;
    // Signed-out devices see only the store directory; nobody receives another business's records or any plain password/PIN.
    const view = await viewPayload(snapshot, await viewerFor(snapshot, readSessionCookie(), sql));
    const base = { ok: true as const, found: true as const, revision: Number(row.revision), updated_at: row.updated_at.toISOString(), etag: view.etag };
    if (data.etag && data.etag === view.etag) return { ...base, notModified: true as const, payload: null };
    return { ...base, notModified: false as const, payload: view.payload };
  });
