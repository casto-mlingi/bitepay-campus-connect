/**
 * One-time clean-up: replaces any password / PIN still stored in plain text with its hash marker.
 * Logins keep working (the same hash is checked); nobody has to reset anything.
 *
 *   Check only (changes nothing):  node --import tsx scripts/rehash-secrets.ts
 *   Apply:                         node --import tsx scripts/rehash-secrets.ts --apply
 *
 * Run it in the Coolify terminal of the BitePay app, after a backup.
 * Prints counts only — never a password, PIN or name.
 */
import postgres from "postgres";
import { SECRET_FIELDS, isHashedSecret, redactProfileSecrets } from "../src/lib/secret-hash";

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const apply = process.argv.includes("--apply");
const sql = postgres(url, { max: 1, prepare: false });

try {
  const result = await sql.begin(async (tx) => {
    const [row] = await tx<{ revision: number; payload: string }[]>`select revision, payload::text as payload from app_snapshots where key='global' for update`;
    if (!row) throw new Error("Shared records not found");
    const snapshot = JSON.parse(row.payload) as { profiles?: Record<string, unknown>[] };
    const profiles = snapshot.profiles ?? [];
    const plain: Record<string, number> = {};
    let changedProfiles = 0;
    const next = profiles.map((p) => {
      let hit = false;
      for (const f of SECRET_FIELDS) {
        const v = p[f];
        if (typeof v === "string" && v && !isHashedSecret(v)) { plain[f] = (plain[f] ?? 0) + 1; hit = true; }
      }
      if (!hit) return p;
      changedProfiles++;
      return redactProfileSecrets(p);
    });
    if (apply && changedProfiles) {
      await tx`update app_snapshots set revision=${Number(row.revision) + 1}, payload=${JSON.stringify({ ...snapshot, profiles: next })}, updated_at=now() where key='global'`;
    }
    return { profiles: profiles.length, profilesWithPlainSecrets: changedProfiles, plainByField: plain, applied: apply && changedProfiles > 0 };
  });
  console.log(JSON.stringify(result, null, 2));
  if (!apply && result.profilesWithPlainSecrets) console.log("Nothing changed. Run again with --apply to hash them.");
} finally {
  await sql.end();
}
