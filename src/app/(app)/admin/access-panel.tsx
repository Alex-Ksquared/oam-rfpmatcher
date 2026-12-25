"use client";
import { Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Badge, Button, Field, Input, Select, Table, Td, Th } from "@/components/ui";
import { api } from "@/lib/api-client";
import { ROLE_LABELS, ROLES, type Role } from "@/lib/types";

type Entry = { id: string; pattern: string; note: string | null; defaultRole: Role };
type UserRow = { id: string; name: string; email: string; role: Role; status: "active" | "disabled"; lastLoginAt: string | null };
const roleOptions = ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>);

export function AccessPanel({ selfId, managedDomains, allowlist, users }: { selfId: string; managedDomains: string[]; allowlist: Entry[]; users: UserRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState<{ pattern: string; defaultRole: Role }>({ pattern: "", defaultRole: "contributor" });
  const [busy, setBusy] = useState(false);
  const act = async (message: string, path: string, method: string, body?: unknown) => {
    setBusy(true);
    try { await api(path, { method, body }); toast.success(message); router.refresh(); return true; }
    catch (e) { toast.error((e as Error).message); router.refresh(); return false; }
    finally { setBusy(false); }
  };
  return (
    <div className="space-y-10">
      <section aria-labelledby="people">
        <h2 id="people" className="mb-2 font-semibold">People</h2>
        <div className="overflow-x-auto"><Table>
          <thead><tr><Th>Name</Th><Th>Email</Th><Th>Role</Th><Th>Last sign-in</Th><Th>Access</Th></tr></thead>
          <tbody>{users.map((u) => (
            <tr key={u.id}>
              <Td className="align-middle font-medium">{u.name}{u.id === selfId && <span className="ml-1.5 font-normal text-ink-3">you</span>}</Td>
              <Td className="align-middle text-ink-2">{u.email}</Td>
              <Td><Select aria-label={`Role for ${u.name}`} className="h-8 w-44" value={u.role} disabled={busy || u.id === selfId} onChange={(e) => void act("Role changed", `/api/admin/users/${u.id}`, "PATCH", { role: e.target.value })}>{roleOptions}</Select></Td>
              <Td className="tabular whitespace-nowrap align-middle text-ink-2">{u.lastLoginAt ?? "Never"}</Td>
              <Td className="align-middle"><span className="flex items-center gap-2"><Badge tone={u.status === "active" ? "strong" : "weak"}>{u.status === "active" ? "Active" : "Turned off"}</Badge>{u.id !== selfId && <Button size="sm" variant="ghost" disabled={busy} aria-label={`${u.status === "active" ? "Turn off" : "Turn on"} access for ${u.name}`} onClick={() => void act(u.status === "active" ? "Access turned off" : "Access turned on", `/api/admin/users/${u.id}`, "PATCH", { status: u.status === "active" ? "disabled" : "active" })}>{u.status === "active" ? "Turn off" : "Turn on"}</Button>}</span></Td>
            </tr>))}</tbody>
        </Table></div>
      </section>
      <section aria-labelledby="allowlist">
        <h2 id="allowlist" className="font-semibold">Allowlist</h2>
        <p className="mb-2 max-w-[70ch] text-sm text-ink-2">Only these domains and addresses can sign in. New people start with the role shown, and an exact address overrides its domain.</p>
        <div className="overflow-x-auto"><Table>
          <thead><tr><Th>Domain or address</Th><Th>Starting role</Th><Th>Note</Th><Th><span className="sr-only">Remove</span></Th></tr></thead>
          <tbody>{allowlist.map((a) => <tr key={a.id}><Td className="align-middle font-mono">{a.pattern}</Td><Td className="align-middle">{ROLE_LABELS[a.defaultRole]}</Td><Td className="align-middle text-ink-2">{a.note ?? "—"}</Td><Td className="text-right">{!managedDomains.includes(a.pattern) && <Button size="icon" variant="ghost" disabled={busy} aria-label={`Remove ${a.pattern}`} onClick={() => void act(`Removed ${a.pattern}`, `/api/admin/allowlist/${a.id}`, "DELETE")}><Trash2 /></Button>}</Td></tr>)}</tbody>
        </Table></div>
        <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await act(`Added ${form.pattern}`, "/api/admin/allowlist", "POST", form)) setForm({ ...form, pattern: "" }); }}>
          <Field label="Domain or address" className="w-72"><Input required placeholder="name@oberweis.net" value={form.pattern} onChange={(e) => setForm({ ...form, pattern: e.target.value })} /></Field>
          <Field label="Starting role" className="w-44"><Select value={form.defaultRole} onChange={(e) => setForm({ ...form, defaultRole: e.target.value as Role })}>{roleOptions}</Select></Field>
          <Button type="submit" busy={busy}><Plus aria-hidden />Add to allowlist</Button>
        </form>
      </section>
    </div>
  );
}
