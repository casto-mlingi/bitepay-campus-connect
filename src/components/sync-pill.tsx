import { useState } from "react";
import { RefreshCw, Cloud, CloudOff, AlertTriangle, GitMerge, CheckCircle2, X } from "lucide-react";
import { useStore } from "@/lib/store";

/**
 * Compact live-sync indicator: shows whether the local view matches the
 * Contabo Postgres snapshot, and lets the user force a refresh.
 */
export function SyncPill({ className = "", compact = false }: { className?: string; compact?: boolean }) {
  const { sync, logout } = useStore();
  const needsSignIn = sync.status === "error" && /sign in again|account is unavailable/i.test(sync.error ?? "");
  const merging = sync.status === "merging";
  const busy = sync.status === "pulling" || sync.status === "pushing" || merging;

  // Data is always saved on the phone first, so a failed upload is shown as
  // "Saved on phone" (retrying automatically) rather than a red error.
  const [open, setOpen] = useState(false);
  const unsafe = !sync.savedOnDevice;
  const waiting = sync.waiting ?? 0;
  const tone = unsafe ? "bg-red-100 text-red-700"
    : sync.status === "error" || sync.status === "offline"
    ? "bg-amber-100 text-amber-700"
    : busy || sync.pendingPush
      ? "bg-slate-100 text-slate-600"
      : "bg-emerald-100 text-emerald-700";

  const label = unsafe ? "Not saved on phone!" : needsSignIn ? "Sign in to sync" : sync.status === "error" ? (waiting > 0 ? `Saved on phone · ${waiting.toLocaleString()} waiting` : "Saved on phone")
    : sync.status === "offline" ? "Offline"
      : merging ? "Merging…"
        : busy ? (sync.status === "pushing" && waiting > 0 ? `Uploading ${waiting.toLocaleString()}…` : "Syncing…")
          : sync.pendingPush ? "Pending"
            : sync.lastSyncedAt ? `Synced ${new Date(sync.lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Synced";

  const Icon = merging ? GitMerge : unsafe || sync.status === "error" ? AlertTriangle : sync.status === "offline" ? CloudOff : (!busy && !sync.pendingPush) ? CheckCircle2 : Cloud;

  const hasProblem = unsafe || sync.status === "error";
  return (
    <span className="relative inline-flex">
    <button
      type="button"
      onClick={() => {
        // Saved work stays on the phone and uploads right after signing in.
        if (needsSignIn) { logout(); window.location.assign("/login"); return; }
        // On a problem, show the real reason (phones have no hover) and retry.
        if (hasProblem) setOpen((o) => !o);
        void sync.pushNow();
        if (!sync.pendingPush) void sync.pullNow();
      }}
      title={needsSignIn ? "Your sign-in expired. Your work is safe on this phone — sign in to upload it." : sync.error ?? "Refresh data from the database"}
      aria-label={label}
      className={`inline-flex items-center gap-1.5 rounded-full h-8 text-[11px] font-semibold ${compact && !hasProblem ? "w-8 justify-center" : "px-2.5"} ${tone} ${className}`}
    >
      <Icon className={compact && !hasProblem ? "w-4 h-4" : "w-3.5 h-3.5"} />
      {(!compact || hasProblem) && <span className="max-[360px]:hidden">{label}</span>}
      {(!compact || hasProblem) && <RefreshCw className={`w-3 h-3 ${busy ? "animate-spin" : ""}`} />}
    </button>
    {open && hasProblem && (
      <div role="status" className="absolute right-0 top-10 z-50 w-72 rounded-xl border bg-background p-3 text-left text-xs shadow-lg">
        <div className="flex items-start justify-between gap-2">
          <span className="font-bold text-sm">Upload status</span>
          <button type="button" aria-label="Close" onClick={() => setOpen(false)}><X className="w-4 h-4" /></button>
        </div>
        {unsafe && <p className="mt-2 font-semibold text-red-700">This device could not save your latest work ({sync.deviceError}). Keep this app open and online until it shows Synced.</p>}
        <p className="mt-2">{sync.waiting === null ? "Changes are waiting to upload." : `${waiting.toLocaleString()} change(s) waiting to upload.`} The app retries automatically.</p>
        {sync.error && <p className="mt-2 break-words text-muted-foreground">Reason: {sync.error}</p>}
        {sync.lastSyncedAt && <p className="mt-2 text-muted-foreground">Last upload: {new Date(sync.lastSyncedAt).toLocaleString()}</p>}
      </div>
    )}
    </span>
  );
}


