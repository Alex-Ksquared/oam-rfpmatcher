"use client";
import { Check, Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { BlockView, VerifyText } from "@/components/domain";
import { Badge, Button, Checkbox, Dialog, Field, Input, Notice, PageHeader, Panel, Select, Table, Tabs, TabsContent, TabsList, TabsTrigger, Td, Textarea, Th } from "@/components/ui";
import { api } from "@/lib/api-client";
import type { Block } from "@/lib/types";
import { formatDate } from "@/lib/verify";
import type { FactDTO, FactInput } from "@/server/facts";

type Strategy = { id: string; name: string; isFirmWide: boolean };
type Boilerplate = { key: string; label: string; blocks: Block[]; markdown: string };
const BLANK: FactInput = { key: "", label: "", value: "", unit: null, asOfDate: null, strategyId: null, source: null, approvedForDisclosure: true };

export function FactsView({ facts, strategies, boilerplate, canEdit }: { facts: FactDTO[]; strategies: Strategy[]; boilerplate: Boilerplate[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string | null; input: FactInput } | null>(null);
  const [approving, setApproving] = useState<string | null>(null);
  const unverified = facts.filter((f) => !f.verified).length;

  const approve = async (fact: FactDTO) => {
    setApproving(fact.id);
    try { await api(`/api/facts/${fact.id}/approve`, { method: "POST" }); toast.success(`Approved ${fact.label}`); router.refresh(); }
    catch (e) { toast.error((e as Error).message); }
    setApproving(null);
  };

  return (
    <>
      <PageHeader title="Firm facts" description="Every draft is checked against these figures. Only an approved, current fact is used as written. Anything else becomes a [VERIFY] marker." actions={canEdit && <Button variant="primary" onClick={() => setEditing({ id: null, input: BLANK })}><Plus aria-hidden />Add fact</Button>} />
      <Tabs defaultValue="facts">
        <TabsList><TabsTrigger value="facts">Canonical facts</TabsTrigger><TabsTrigger value="text">Approved text</TabsTrigger></TabsList>
        <TabsContent value="facts" className="pt-5">
          {unverified > 0 && <Notice tone="partial" className="mb-4">{unverified} of {facts.length} facts can&apos;t be used in drafts yet.{canEdit ? " Edit each one with a confirmed value, then approve it." : " Compliance or an administrator can confirm them."}</Notice>}
          <Panel className="overflow-x-auto">
            <Table>
              <thead><tr><Th>Fact</Th><Th className="min-w-60">Value</Th><Th>As of</Th><Th>Scope</Th><Th>Source</Th><Th>Status</Th>{canEdit && <Th><span className="sr-only">Actions</span></Th>}</tr></thead>
              <tbody>
                {facts.map((f) => (
                  <tr key={f.id} className="last:[&>td]:border-b-0">
                    <Td><p className="font-medium">{f.label}</p><p className="font-mono text-xs text-ink-3">{f.key}</p></Td>
                    <Td><VerifyText text={f.value} />{f.unit && <span className="text-ink-3"> {f.unit}</span>}{!f.approvedForDisclosure && <p className="mt-0.5 text-xs text-danger">Not for disclosure to prospects</p>}</Td>
                    <Td className="tabular whitespace-nowrap">{formatDate(f.asOfDate)}</Td>
                    <Td className="whitespace-nowrap text-ink-2">{f.strategyName ?? "Firm-Wide"}</Td>
                    <Td className="max-w-56 text-ink-2">{f.source ?? "—"}</Td>
                    <Td className="whitespace-nowrap">{f.verified ? <Badge tone="strong">Verified</Badge> : <Badge tone="partial">Unverified</Badge>}<p className="mt-1 max-w-52 whitespace-normal text-xs text-ink-3">{f.verified ? `${f.approvedByName ?? "Approved"}, ${formatDate(f.approvedAt)}` : f.reason}</p></Td>
                    {canEdit && <Td><div className="flex justify-end gap-1.5">
                      {!f.approvedAt && !f.isPlaceholder && <Button size="sm" busy={approving === f.id} onClick={() => void approve(f)}><Check aria-hidden />Approve</Button>}
                      <Button size="sm" variant="ghost" aria-label={`Edit ${f.label}`} onClick={() => setEditing({ id: f.id, input: { key: f.key, label: f.label, value: f.value, unit: f.unit, asOfDate: f.asOfDate, strategyId: f.strategyId, source: f.source, approvedForDisclosure: f.approvedForDisclosure } })}><Pencil aria-hidden />Edit</Button>
                    </div></Td>}
                  </tr>
                ))}
              </tbody>
            </Table>
          </Panel>
        </TabsContent>
        <TabsContent value="text" className="pt-5"><BoilerplateList items={boilerplate} canEdit={canEdit} /></TabsContent>
      </Tabs>
      {editing && <FactDialog key={editing.id ?? "new"} {...editing} strategies={strategies} onClose={() => setEditing(null)} />}
    </>
  );
}

function FactDialog({ id, input, strategies, onClose }: { id: string | null; input: FactInput; strategies: Strategy[]; onClose: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(input);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<FactInput>) => setForm((f) => ({ ...f, ...patch }));
  const save = async () => {
    setBusy(true); setError(null);
    try { await api(id ? `/api/facts/${id}` : "/api/facts", { method: id ? "PATCH" : "POST", body: form }); toast.success("Fact saved. It needs approval before drafts can use it."); router.refresh(); onClose(); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()} title={id ? "Edit fact" : "Add fact"} description="Saving clears any earlier approval." footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" form="fact-form" busy={busy}>Save fact</Button></>}>
      <form id="fact-form" className="grid gap-4 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
        {error && <Notice tone="danger" className="sm:col-span-2">{error}</Notice>}
        <Field label="Label"><Input required value={form.label} onChange={(e) => set({ label: e.target.value })} /></Field>
        <Field label="Key" hint="Lowercase, with underscores"><Input required className="font-mono" value={form.key} onChange={(e) => set({ key: e.target.value })} /></Field>
        <Field label="Value" className="sm:col-span-2"><Textarea required value={form.value} onChange={(e) => set({ value: e.target.value })} /></Field>
        <Field label="Unit"><Input value={form.unit ?? ""} placeholder="USD millions" onChange={(e) => set({ unit: e.target.value || null })} /></Field>
        <Field label="As of"><Input type="date" value={form.asOfDate ?? ""} onChange={(e) => set({ asOfDate: e.target.value || null })} /></Field>
        <Field label="Scope"><Select value={form.strategyId ?? ""} onChange={(e) => set({ strategyId: e.target.value || null })}><option value="">Firm-Wide</option>{strategies.filter((s) => !s.isFirmWide && s.name !== "Custom").map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select></Field>
        <Field label="Source"><Input value={form.source ?? ""} placeholder="Form ADV Part 1, Item 5.F" onChange={(e) => set({ source: e.target.value || null })} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={form.approvedForDisclosure} onChange={(e) => set({ approvedForDisclosure: e.target.checked })} />May be shown to prospects</label>
      </form>
    </Dialog>
  );
}

function BoilerplateList({ items, canEdit }: { items: Boilerplate[]; canEdit: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async (key: string) => {
    setBusy(true);
    try { await api("/api/boilerplate", { method: "PATCH", body: { key, markdown: draft } }); toast.success("Text saved"); setEditing(null); router.refresh(); }
    catch (e) { toast.error((e as Error).message); }
    setBusy(false);
  };
  return (
    <div className="max-w-4xl divide-y divide-line border-y border-line">
      {items.map((b) => (
        <section key={b.key} className="py-5">
          <div className="mb-2 flex items-center justify-between gap-3"><h2 className="font-semibold">{b.label}</h2>{canEdit && editing !== b.key && <Button size="sm" variant="ghost" onClick={() => { setEditing(b.key); setDraft(b.markdown); }}><Pencil aria-hidden />Edit</Button>}</div>
          {editing === b.key ? (
            <div className="space-y-2">
              <Textarea aria-label={b.label} rows={10} value={draft} onChange={(e) => setDraft(e.target.value)} />
              <p className="text-xs text-ink-3">Markdown works here: **bold**, *italic*, lists and tables.{b.key === "transmittal_letter" && " {rfp_title}, {strategy} and {prospect} are filled in for each RFP."}</p>
              <div className="flex gap-2"><Button size="sm" variant="primary" busy={busy} onClick={() => void save(b.key)}>Save text</Button><Button size="sm" onClick={() => setEditing(null)}>Cancel</Button></div>
            </div>
          ) : <BlockView blocks={b.blocks} className="max-w-[80ch] text-sm text-ink-2" />}
        </section>
      ))}
    </div>
  );
}
