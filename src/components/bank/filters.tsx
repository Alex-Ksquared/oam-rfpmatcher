"use client";
import { Bookmark, Search, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button, Field, Input, Popover, PopoverContent, PopoverTrigger, Select } from "@/components/ui";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { CATEGORIES, COMPLIANCE_STATUSES, FRESHNESS } from "@/lib/types";
import type { BankOptions } from "@/server/bank/service";

type Query = Record<string, string | undefined>;
export const toQuery = (q: Query) => new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();

export function BankFiltersBar({ filters, options, saved }: { filters: Query; options: BankOptions; saved: { id: string; name: string; query: string }[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [search, setSearch] = useState(filters.q ?? "");
  const [name, setName] = useState("");
  const go = (next: Query) => start(() => router.push(`/bank?${toQuery(next)}`, { scroll: false }));
  const set = (key: string, value: string) => go({ ...filters, q: search.trim() || undefined, page: undefined, [key]: value || undefined });
  const { page: _page, ...active } = filters;
  const count = Object.values(active).filter(Boolean).length;
  const pick = (key: string, label: string, choices: { value: string; label: string }[]) => (
    <Select aria-label={label} value={filters[key] ?? ""} onChange={(e) => set(key, e.target.value)} className={cn(filters[key] && "border-navy bg-navy-soft font-medium")}>
      <option value="">{label}</option>
      {choices.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
    </Select>
  );
  const plain = (list: readonly string[]) => list.map((v) => ({ value: v, label: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    try { await api("/api/bank/filters", { body: { name, query: toQuery(active) } }); setName(""); toast.success("Filter saved"); router.refresh(); } catch (error) { toast.error((error as Error).message); }
  }
  async function remove(id: string) {
    try { await api(`/api/bank/filters/${id}`, { method: "DELETE" }); router.refresh(); } catch (error) { toast.error((error as Error).message); }
  }

  return (
    <div className="mb-4 space-y-2.5" aria-busy={pending}>
      <form className="flex gap-2" role="search" onSubmit={(e) => { e.preventDefault(); set("q", search.trim()); }}>
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-ink-3" aria-hidden />
          <Input type="search" aria-label="Search the bank" placeholder="Search by question, topic or wording" value={search} onChange={(e) => { setSearch(e.target.value); if (!e.target.value && filters.q) set("q", ""); }} className="pl-9" />
        </div>
        <Button type="submit" busy={pending}>Search</Button>
        <Popover>
          <PopoverTrigger asChild><Button><Bookmark aria-hidden />Saved filters</Button></PopoverTrigger>
          <PopoverContent align="end">
            {saved.length ? <ul className="mb-3 space-y-0.5">{saved.map((f) => (
              <li key={f.id} className="flex items-center justify-between gap-2">
                <button className="flex-1 truncate rounded-sm px-1.5 py-1 text-left hover:bg-navy-soft" onClick={() => { const q = Object.fromEntries(new URLSearchParams(f.query)); setSearch(q.q ?? ""); go(q); }}>{f.name}</button>
                <Button variant="ghost" size="icon" aria-label={`Delete ${f.name}`} onClick={() => remove(f.id)}><Trash2 /></Button>
              </li>))}</ul> : <p className="mb-3 text-ink-2">Set some filters, then save them here.</p>}
            <form onSubmit={save} className="flex items-end gap-2 border-t border-line pt-3">
              <Field label="Save current filters as" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} required maxLength={80} disabled={!count} /></Field>
              <Button type="submit" disabled={!count || !name.trim()}>Save</Button>
            </form>
          </PopoverContent>
        </Popover>
      </form>
      <div className="grid grid-cols-2 gap-2 md:grid-cols-3 xl:grid-cols-6">
        {pick("strategy", "Any strategy", options.strategies.map((s) => ({ value: s.id, label: s.name })))}
        {pick("category", "Any category", plain(CATEGORIES))}
        {pick("source", "Any source", options.sources.map((s) => ({ value: s.id, label: s.title })))}
        {pick("status", "Any active status", plain(COMPLIANCE_STATUSES))}
        {pick("freshness", "Any freshness", plain(FRESHNESS))}
        {pick("owner", "Any owner", [{ value: "none", label: "No owner" }, ...options.people.map((p) => ({ value: p.id, label: p.name }))])}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-2">Vintage from<Input type="date" aria-label="Vintage from" value={filters.from ?? ""} onChange={(e) => set("from", e.target.value)} className="w-36" /></label>
        <label className="flex items-center gap-1.5 text-sm text-ink-2">to<Input type="date" aria-label="Vintage to" value={filters.to ?? ""} onChange={(e) => set("to", e.target.value)} className="w-36" /></label>
        {count > 0 && <Button variant="ghost" onClick={() => { setSearch(""); go({}); }}><X aria-hidden />Clear</Button>}
      </div>
    </div>
  );
}
