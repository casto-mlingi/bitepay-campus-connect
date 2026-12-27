import { useState } from "react";
import { useStore, type Profile } from "@/lib/store";
import { RECORD_TYPES, recordBlock, type StaffRecord } from "@/lib/staff-records";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function StaffRecords({ person, role }: { person: Profile; role: string }) {
  const { store, currentUser, hasStaffRole, addStaffRecord, updateStaffRecord } = useStore();
  const [kind, setKind] = useState<StaffRecord["kind"]>("incident"), [type, setType] = useState<string>(RECORD_TYPES.incident[0]);
  const [text, setText] = useState(""), [happened, setHappened] = useState(() => new Date().toLocaleDateString("en-CA")), [msg, setMsg] = useState("");
  if (!store || !currentUser) return null;
  const owner = hasStaffRole("owner");
  const may = !recordBlock({ id: currentUser.id, isSupervisor: hasStaffRole("supervisor"), isOwner: owner }, { id: person.id, role });
  const list = (person.records ?? []).filter((r) => r.store_id === store.id).sort((a, b) => b.at - a.at);
  const save = () => {
    const res = addStaffRecord(person.id, { kind, type, text, happened });
    setMsg(res.ok ? "Recorded" : res.reason);
    if (res.ok) setText("");
  };
  const ask = (r: StaffRecord, field: "reply" | "outcome") => {
    const value = window.prompt(field === "reply" ? "The employee's reply, in their words" : "Outcome. This closes the record.", r[field] ?? "")?.trim();
    if (value) { const res = updateStaffRecord(person.id, r.id, { [field]: value }); setMsg(res.ok ? "Saved" : res.reason); }
  };
  const select = "h-9 border rounded-md bg-background px-2 text-sm";
  return (
    <section className="border-t pt-3 space-y-2">
      <h3 className="font-semibold">Incidents and praise</h3>
      {may && <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); save(); }}>
        <div className="flex flex-wrap gap-2">
          <select aria-label="Kind" className={select} value={kind} onChange={(e) => { const k = e.target.value as StaffRecord["kind"]; setKind(k); setType(RECORD_TYPES[k][0]); }}><option value="incident">Incident</option><option value="praise">Praise</option></select>
          <select aria-label="Type" className={select} value={type} onChange={(e) => setType(e.target.value)}>{RECORD_TYPES[kind].map((t) => <option key={t}>{t}</option>)}</select>
          <Input type="date" aria-label="Date it happened" className="w-40" value={happened} onChange={(e) => setHappened(e.target.value)} />
        </div>
        <textarea aria-label="What happened" maxLength={500} placeholder="What happened? Write facts only." className="w-full border rounded-md bg-background p-2 text-sm" rows={3} value={text} onChange={(e) => setText(e.target.value)} />
        <Button type="submit" variant="outline" className="w-full" disabled={!text.trim()}>Record</Button>
      </form>}
      {msg && <p role="status" className="text-sm">{msg}</p>}
      {list.map((r) => (
        <div key={r.id} className={`rounded-xl border p-2 text-sm ${r.withdrawn ? "opacity-60" : ""}`}>
          <p className="font-semibold">{r.kind === "praise" ? "Praise" : "Incident"} · {r.type}<span className="float-right text-xs font-normal">{r.withdrawn ? "Withdrawn" : r.closed_at ? "Closed" : "Open"}</span></p>
          <p className="break-words">{r.text}</p>
          <p className="text-xs text-muted-foreground">{r.happened} · recorded by {r.by}</p>
          {r.reply && <p className="break-words"><b>Reply:</b> {r.reply}</p>}
          {r.outcome && <p className="break-words"><b>Outcome:</b> {r.outcome}</p>}
          {!r.closed_at && !r.withdrawn && may && <div className="flex flex-wrap gap-2 pt-1">
            <Button size="sm" variant="ghost" onClick={() => ask(r, "reply")}>Add reply</Button>
            {owner && <Button size="sm" variant="ghost" onClick={() => ask(r, "outcome")}>Close</Button>}
            {owner && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Withdraw this record? It stays visible as withdrawn.")) updateStaffRecord(person.id, r.id, { withdrawn: true }); }}>Withdraw</Button>}
          </div>}
        </div>
      ))}
      {!list.length && <p className="text-sm text-muted-foreground">Nothing recorded.</p>}
    </section>
  );
}
