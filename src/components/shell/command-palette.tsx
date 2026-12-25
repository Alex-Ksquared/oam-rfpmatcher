"use client";
import { Command } from "cmdk";
import { BookOpenText, CornerDownLeft, FileQuestion, FileStack, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { useEffect, useState } from "react";
import { api } from "@/lib/api-client";
import type { SearchResults } from "@/server/search";

const EMPTY: SearchResults = { rfps: [], questions: [], pairs: [] };
const ACTIONS = [
  { href: "/rfps/new", label: "Start a new RFP" },
  { href: "/bank/upload", label: "Upload past responses to the bank" },
  { href: "/bank/duplicates", label: "Review duplicate questions" },
];

export function CommandPalette({ open, onOpenChange, routes }: { open: boolean; onOpenChange: (open: boolean) => void; routes: { href: string; label: string }[] }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResults>(EMPTY);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const term = query.trim();

  useEffect(() => {
    if (!open || term.length < 2) return;
    const abort = new AbortController();
    const timer = setTimeout(async () => {
      setState("loading");
      try {
        setResults(await api<SearchResults>(`/api/search?q=${encodeURIComponent(term)}`, { signal: abort.signal }));
        setState("idle");
      } catch { if (!abort.signal.aborted) setState("error"); }
    }, 160);
    return () => { clearTimeout(timer); abort.abort(); };
  }, [open, term]);

  const go = (href: string) => { onOpenChange(false); setQuery(""); setResults(EMPTY); router.push(href); };
  const lower = term.toLowerCase();
  const nav = [...routes, ...ACTIONS].filter((r) => r.label.toLowerCase().includes(lower));
  const found = term.length < 2 ? EMPTY : results;

  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-navy/35" />
        <D.Content aria-describedby={undefined} className="fixed left-1/2 top-[14vh] z-50 w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 overflow-hidden rounded-lg bg-surface shadow-pop">
          <D.Title className="sr-only">Search and commands</D.Title>
          <Command shouldFilter={false} label="Search and commands">
            <Command.Input value={query} onValueChange={setQuery} placeholder="Search RFPs, questions and the Q&A bank" className="h-12 w-full border-b border-line px-4 text-base outline-none placeholder:text-ink-3" />
            <Command.List className="max-h-[56vh] overflow-y-auto p-2 [&_[cmdk-group-heading]]:px-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-ink-3">
              <Command.Empty className="px-3 py-8 text-center text-sm text-ink-2">{state === "loading" ? "Searching…" : state === "error" ? "Search failed. Try again." : `Nothing matches “${term}”.`}</Command.Empty>
              {found.rfps.length > 0 && <Command.Group heading="RFPs">{found.rfps.map((r) => <Row key={r.id} value={`rfp-${r.id}`} onSelect={() => go(r.href)} icon={<FileStack />} title={r.title} meta={r.prospect} />)}</Command.Group>}
              {found.questions.length > 0 && <Command.Group heading="Questions">{found.questions.map((q) => <Row key={q.id} value={`q-${q.id}`} onSelect={() => go(q.href)} icon={<FileQuestion />} number={q.number} title={q.text} meta={q.project} />)}</Command.Group>}
              {found.pairs.length > 0 && <Command.Group heading="Q&A bank">{found.pairs.map((p) => <Row key={p.id} value={`p-${p.id}`} onSelect={() => go(`/bank/${p.id}`)} icon={<BookOpenText />} number={p.number} title={p.text} meta={p.source} />)}</Command.Group>}
              {nav.length > 0 && <Command.Group heading="Go to">{nav.map((r) => <Row key={r.href} value={r.href} onSelect={() => go(r.href)} icon={ACTIONS.includes(r) ? <Plus /> : <CornerDownLeft />} title={r.label} />)}</Command.Group>}
            </Command.List>
          </Command>
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

function Row({ value, onSelect, icon, number, title, meta }: { value: string; onSelect: () => void; icon: React.ReactNode; number?: string; title: string; meta?: string }) {
  return (
    <Command.Item value={value} onSelect={onSelect} className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm data-[selected=true]:bg-navy-soft [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-ink-3">
      {icon}
      {number && <span className="shrink-0 font-mono text-xs text-ink-2">{number}</span>}
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {meta && <span className="max-w-48 shrink-0 truncate text-xs text-ink-3">{meta}</span>}
    </Command.Item>
  );
}
