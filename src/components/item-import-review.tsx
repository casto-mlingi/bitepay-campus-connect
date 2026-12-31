import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, History, Undo2 } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { useStore, type ItemImportDone } from "@/lib/store";
import {
  buildPlan, selection, summarize, COLUMN, FIELDS_BY_KIND, FIELD_LABEL, MAX_KEPT_CHANGES,
  type Change, type Existing, type Field, type ImportPlan, type Kind, type PlanRow, type Selection,
} from "@/lib/import-update";
import { validTaxCode } from "@/lib/vat";

type Result = { ok: true; value: ItemImportDone } | { ok: false; reason: string };
const PAGE = 25;
const num = (v: string | number) => (typeof v === "number" ? v.toLocaleString("en-US", { maximumFractionDigits: 3 }) : v || "none");
const when = (ms: number) => new Date(ms).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

function Diff({ c }: { c: Change }) {
  const delta = typeof c.before === "number" && typeof c.after === "number" && (c.field === "stock") ? c.after - c.before : null;
  return (
    <div className="text-sm">
      <span className="text-muted-foreground">{FIELD_LABEL[c.field]}</span>{" "}
      <span className="line-through text-muted-foreground">{num(c.before)}</span> → <b>{num(c.after)}</b>
      {delta !== null && <span className={`ml-1 font-semibold ${delta > 0 ? "text-success" : "text-destructive"}`}>({delta > 0 ? "+" : ""}{num(Math.round(delta * 1000) / 1000)})</span>}
    </div>
  );
}

const KIND_BADGE: Record<PlanRow["kind"], { text: string; cls: string }> = {
  new: { text: "New", cls: "bg-primary/10 text-primary" },
  update: { text: "Changes", cls: "bg-success/10 text-success" },
  same: { text: "No change", cls: "bg-muted text-muted-foreground" },
  problem: { text: "Problem", cls: "bg-destructive/10 text-destructive" },
};
type Tab = "all" | "changes" | "new" | "check" | "problems" | "same";

/**
 * The owner's review of a file before anything is saved: each row is matched to an item, shown with what would
 * change, and ticked or unticked. Nothing is written until "Apply".
 */
export function ItemImportReview({ kind, fileName, file, existing, units, categories, defaultTax, allowed, onApply, onClose }: {
  /** The fields this kind of item really has here (a restaurant dish has no stock or cost). */
  allowed: Field[];
  kind: Kind; fileName: string; file: Record<string, string>[]; existing: Existing[]; units: readonly string[];
  categories: string[]; defaultTax: string; onApply: (s: Selection, fileName: string) => Result; onClose: () => void;
}) {
  const cols = COLUMN[kind];
  // Only the columns the file really has can be switched on.
  const present = useMemo(() => FIELDS_BY_KIND[kind].filter((f) => allowed.includes(f) && cols[f] && file.some((r) => (r[cols[f]!] ?? "").trim() !== "")), [kind, cols, file, allowed]);
  const [enabled, setEnabled] = useState<Set<Field>>(() => new Set(present));
  const [off, setOff] = useState<Set<number>>(new Set());
  const [zero, setZero] = useState<Set<string>>(new Set());
  const [tab, setTab] = useState<Tab>("all");
  const [shown, setShown] = useState(PAGE);
  const [missingShown, setMissingShown] = useState(200);
  const [done, setDone] = useState<ItemImportDone | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const cats = useMemo(() => new Set(categories.map((c) => c.toLowerCase())), [categories]);
  const plan: ImportPlan = useMemo(
    () => buildPlan(file, existing, { kind, enabled, units, defaultTax, validTax: (c) => validTaxCode(c), categories: cats }),
    [file, existing, kind, enabled, units, defaultTax, cats],
  );
  const sum = summarize(plan);
  const chosen = useMemo(() => new Set(plan.rows.filter((r) => (r.kind === "new" || r.kind === "update") && !off.has(r.line)).map((r) => r.line)), [plan, off]);
  const pick = useMemo(() => selection(plan, chosen, zero), [plan, chosen, zero]);
  const total = pick.news.length + pick.updates.length + pick.zero.length;
  const flagged = plan.rows.filter((r) => chosen.has(r.line) && r.warnings.length).length;
  const keptChanges = pick.updates.reduce((n, u) => n + u.changes.filter((c) => kind === "raw" || c.field !== "stock").length, 0) + pick.zero.length * (kind === "raw" ? 1 : 0);

  const visible = plan.rows.filter((r) => {
    switch (tab) {
      case "changes": return r.kind === "update";
      case "new": return r.kind === "new";
      case "check": return r.warnings.length > 0 && r.kind !== "problem";
      case "problems": return r.kind === "problem";
      case "same": return r.kind === "same";
      default: return true;
    }
  });
  const toggle = <T,>(set: Set<T>, v: T, on: boolean) => { const n = new Set(set); if (on) n.add(v); else n.delete(v); return n; };

  const apply = () => {
    setBusy(true); setError("");
    const res = onApply(pick, fileName);
    setBusy(false);
    if (res.ok) setDone(res.value); else setError(res.reason);
  };

  if (done) {
    return (
      <Modal title="Import saved" size="md" onClose={onClose}>
        <div className="space-y-3 text-sm" role="status">
          <p className="flex items-center gap-2 font-bold text-success"><CheckCircle2 className="w-5 h-5" /> {fileName}</p>
          <ul className="space-y-1">
            {done.added > 0 && <li>{done.added} new item(s) added</li>}
            {done.updated > 0 && <li>{done.updated} existing item(s) updated</li>}
            {done.stock_up > 0 && <li>{done.stock_up} item(s) with stock increased</li>}
            {done.stock_down > 0 && <li>{done.stock_down} item(s) with stock decreased</li>}
            {done.zeroed > 0 && <li>{done.zeroed} item(s) not in the file set to 0</li>}
            {done.skipped > 0 && <li className="text-amber-600">{done.skipped} change(s) were refused when saving</li>}
          </ul>
          {done.sheet_no != null && <p className="text-muted-foreground">Stock changes are on stock sheet STK-{String(done.sheet_no).padStart(4, "0")} in the Wastage report.</p>}
          <p className="text-muted-foreground">{done.can_undo ? "If this was a mistake, open Import history and press Undo." : `This import changed more than ${MAX_KEPT_CHANGES.toLocaleString()} fields, so it cannot be taken back automatically.`}</p>
          <button type="button" onClick={onClose} className="w-full min-h-11 rounded-xl bg-primary text-primary-foreground font-semibold">Done</button>
        </div>
      </Modal>
    );
  }

  const chip = (t: Tab, label: string, n: number) => (
    <button key={t} type="button" onClick={() => { setTab(t); setShown(PAGE); }} aria-pressed={tab === t} className={`h-9 px-3 rounded-full border text-xs font-semibold whitespace-nowrap ${tab === t ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"}`}>{label} {n}</button>
  );
  return (
    <Modal title={`Review: ${fileName}`} size="xl" onClose={onClose}>
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">Nothing is saved until you press Apply. A blank cell leaves the item as it is. Names, barcodes and SKUs are only used to find the item.</p>

        <fieldset className="rounded-xl border p-3">
          <legend className="px-1 text-xs font-bold uppercase tracking-wide text-muted-foreground">Update these columns</legend>
          {present.length === 0 && <p className="text-sm text-destructive">This file has no column to update. Use the Export file as your starting point.</p>}
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {present.map((f) => (
              <label key={f} className="flex items-center gap-2 text-sm min-h-9">
                <input type="checkbox" checked={enabled.has(f)} onChange={(e) => setEnabled(toggle(enabled, f, e.target.checked))} className="w-4 h-4" /> {FIELD_LABEL[f]}
              </label>
            ))}
          </div>
          {enabled.has("cost") && kind === "product" && <p className="mt-2 text-xs text-muted-foreground">Cost sets the item's base cost. Items that were bought before still average in what the purchases cost.</p>}
        </fieldset>

        <div className="flex flex-wrap gap-2 text-xs" aria-label="Summary">
          <span className="rounded-full bg-primary/10 text-primary px-3 py-1 font-semibold">{sum.added} new</span>
          <span className="rounded-full bg-success/10 text-success px-3 py-1 font-semibold">{sum.updated} to change</span>
          <span className="rounded-full bg-muted px-3 py-1 font-semibold">{sum.same} no change</span>
          {sum.problems > 0 && <span className="rounded-full bg-destructive/10 text-destructive px-3 py-1 font-semibold">{sum.problems} problem(s)</span>}
          {plan.missing.length > 0 && <span className="rounded-full bg-amber-500/10 text-amber-600 px-3 py-1 font-semibold">{plan.missing.length} not in file</span>}
        </div>

        <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Show rows">
          {chip("all", "All", plan.rows.length)}{chip("changes", "Changes", sum.updated)}{chip("new", "New", sum.added)}
          {chip("check", "Check", plan.rows.filter((r) => r.warnings.length && r.kind !== "problem").length)}{chip("problems", "Problems", sum.problems)}{chip("same", "No change", sum.same)}
        </div>

        <ul className="space-y-2">
          {visible.slice(0, shown).map((r) => {
            const selectable = r.kind === "new" || r.kind === "update";
            const badge = KIND_BADGE[r.kind];
            return (
              <li key={r.line} className={`rounded-xl border p-3 ${r.kind === "problem" ? "border-destructive/40" : ""}`}>
                <div className="flex items-start gap-3">
                  {selectable
                    ? <input type="checkbox" aria-label={`Apply line ${r.line}: ${r.name}`} checked={chosen.has(r.line)} onChange={(e) => setOff(toggle(off, r.line, !e.target.checked))} className="mt-1 w-5 h-5 shrink-0" />
                    : <span className="w-5 shrink-0" />}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold break-words">{r.name || `Line ${r.line}`}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badge.cls}`}>{badge.text}</span>
                      <span className="text-[11px] text-muted-foreground">line {r.line}{r.matchedBy ? ` · found by ${r.matchedBy}` : ""}</span>
                    </div>
                    {r.kind === "new" && <p className="text-sm text-muted-foreground">Not in the system yet. It will be added{(r.file.price || "").trim() ? ` at ${num(Number(r.file.price.replace(/[,\s]/g, "")) || 0)}` : ""}.</p>}
                    {r.changes.map((c) => <Diff key={c.field} c={c} />)}
                    {r.warnings.map((w) => <p key={w} className="flex gap-1.5 text-xs text-amber-600"><AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{w}</p>)}
                    {r.problem && <p className="text-sm text-destructive">{r.problem}</p>}
                  </div>
                </div>
              </li>
            );
          })}
          {visible.length === 0 && <li className="rounded-xl border p-6 text-center text-sm text-muted-foreground">Nothing in this view.</li>}
        </ul>
        {visible.length > shown && <button type="button" onClick={() => setShown(shown + PAGE)} className="w-full min-h-10 rounded-xl border text-sm font-semibold hover:bg-muted">Show more ({visible.length - shown} left)</button>}

        {plan.missing.length > 0 && (
          <section className="rounded-xl border border-amber-500/40 p-3 space-y-2" aria-label="Items not in the file">
            <h3 className="font-bold text-sm">In the system with stock, but not in the file ({plan.missing.length})</h3>
            <p className="text-xs text-muted-foreground">Tick the ones that are really gone to set their stock to 0. Unticked items stay as they are.</p>
            <label className="flex items-center gap-2 text-sm font-semibold min-h-9">
              <input type="checkbox" className="w-4 h-4" checked={zero.size === plan.missing.length} onChange={(e) => setZero(e.target.checked ? new Set(plan.missing.map((m) => m.id)) : new Set())} /> Select all
            </label>
            <ul className="max-h-64 overflow-y-auto space-y-1">
              {plan.missing.slice(0, missingShown).map((m) => (
                <li key={m.id}><label className="flex items-center gap-2 text-sm min-h-9"><input type="checkbox" className="w-4 h-4" checked={zero.has(m.id)} onChange={(e) => setZero(toggle(zero, m.id, e.target.checked))} /> <span className="flex-1 break-words">{m.name}</span> <span className="text-muted-foreground">{num(m.stock ?? 0)} → 0</span></label></li>
              ))}
            </ul>
            {plan.missing.length > missingShown && <button type="button" onClick={() => setMissingShown(missingShown + 300)} className="w-full min-h-10 rounded-xl border text-sm font-semibold hover:bg-muted">Show more ({plan.missing.length - missingShown} left)</button>}
          </section>
        )}

        {error && <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {keptChanges > MAX_KEPT_CHANGES && <p role="alert" className="rounded-lg bg-amber-500/10 px-3 py-2 text-sm text-amber-700">This changes more than {MAX_KEPT_CHANGES.toLocaleString()} fields, so it will not be possible to take it back automatically.</p>}
        <div className="sticky bottom-0 -mx-1 bg-background/95 backdrop-blur px-1 py-2 border-t">
          <button type="button" onClick={apply} disabled={busy || total === 0} className="w-full min-h-12 rounded-xl bg-primary text-primary-foreground font-bold disabled:opacity-50">
            {total === 0 ? "Nothing selected" : `Apply ${total} change${total === 1 ? "" : "s"}`}{flagged > 0 && total > 0 ? ` (${flagged} to check)` : ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/** Every file that updated items, with a button to take the import back. Owner only. */
export function ItemImportHistory({ kind }: { kind: Kind }) {
  const { itemImports, undoItemImport, hasStaffRole } = useStore();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [msg, setMsg] = useState("");
  if (!hasStaffRole("owner")) return null;
  const list = itemImports.filter((i) => i.kind === kind);
  const undo = (id: string) => {
    const r = undoItemImport(id);
    setAsking(null);
    setMsg(r.ok ? `Taken back: ${r.value.restored} restored${r.value.skipped ? `, ${r.value.skipped} left alone because they were changed again` : ""}${r.value.archived ? `, ${r.value.archived} new item(s) archived` : ""}${r.value.kept ? `, ${r.value.kept} new item(s) stay in the list with 0 stock` : ""}.` : r.reason);
  };
  return (
    <>
      <button type="button" onClick={() => { setOpen(true); setMsg(""); }} className="inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border text-sm font-semibold hover:bg-muted"><History className="w-4 h-4" /> Import history{list.length ? ` (${list.length})` : ""}</button>
      {open && (
        <Modal title="Import history" size="lg" onClose={() => setOpen(false)}>
          <div className="space-y-3">
            {msg && <p role="status" className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}
            {list.length === 0 && <p className="text-sm text-muted-foreground">No file has updated items yet.</p>}
            <ul className="space-y-2">
              {list.map((i) => (
                <li key={i.id} className="rounded-xl border p-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0"><p className="font-semibold break-words">{i.file_name}</p><p className="text-xs text-muted-foreground">{when(i.created_at)} · {i.by_name}</p></div>
                    {i.undone_at ? <span className="text-xs font-semibold text-muted-foreground">Taken back {when(i.undone_at)}</span>
                      : i.no_undo ? <span className="text-xs text-muted-foreground">Too large to take back</span>
                      : asking === i.id ? (
                        <span className="flex items-center gap-2"><button type="button" onClick={() => undo(i.id)} className="h-9 px-3 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold">Yes, undo</button><button type="button" onClick={() => setAsking(null)} className="h-9 px-3 rounded-lg border text-sm font-semibold">No</button></span>
                      ) : <button type="button" onClick={() => setAsking(i.id)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border text-sm font-semibold hover:bg-muted"><Undo2 className="w-4 h-4" /> Undo</button>}
                  </div>
                  <p className="text-sm text-muted-foreground">{[i.added && `${i.added} added`, i.updated && `${i.updated} updated`, i.stock_up && `${i.stock_up} stock up`, i.stock_down && `${i.stock_down} stock down`, i.zeroed && `${i.zeroed} set to 0`].filter(Boolean).join(" · ") || "No changes"}{i.sheet_no != null ? ` · sheet STK-${String(i.sheet_no).padStart(4, "0")}` : ""}</p>
                  {asking === i.id && <p className="text-xs text-muted-foreground">Stock goes back by what this file changed; sales and purchases since are kept. Fields someone changed again are left alone.</p>}
                </li>
              ))}
            </ul>
          </div>
        </Modal>
      )}
    </>
  );
}
