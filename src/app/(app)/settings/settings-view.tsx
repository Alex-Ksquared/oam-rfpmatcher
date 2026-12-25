"use client";
import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Badge, Button, Checkbox, Field, Input, Notice, Select, Table, Tabs, TabsContent, TabsList, TabsTrigger, Td, Textarea, Th } from "@/components/ui";
import { api } from "@/lib/api-client";
import { APPENDICES, APPENDIX_LABELS, ROLE_LABELS, type Brand, type ExportDefaults, type Role } from "@/lib/types";

const FONTS = ["Georgia", "Cambria", "Times New Roman", "Garamond", "Calibri", "Arial"];
type SettingsData = { stalenessDays: number; maxUploadMb: number; brand: Brand; exportDefaults: ExportDefaults };
type StrategyRow = { id: string; name: string; benchmarkLabel: string | null; active: boolean; builtIn: boolean };

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const save = async (message: string, path: string, method: string, body: unknown) => {
    setBusy(true);
    try { await api(path, { method, body }); toast.success(message); router.refresh(); return true; }
    catch (e) { toast.error((e as Error).message); return false; }
    finally { setBusy(false); }
  };
  return { busy, save };
}
/** A heading and help text on the left, the form on the right. */
function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-b border-line py-7 last:border-0 md:grid-cols-[15rem_1fr]">
      <div><h2 className="font-semibold">{title}</h2>{description && <div className="mt-1 text-sm text-ink-2">{description}</div>}</div>
      <div className="min-w-0 max-w-2xl">{children}</div>
    </section>
  );
}

export function SettingsView({ user, hasPassword, canEdit, settings, strategies }: { user: { name: string; email: string; role: Role }; hasPassword: boolean; canEdit: boolean; settings: SettingsData; strategies: StrategyRow[] }) {
  return (
    <Tabs defaultValue="profile">
      <TabsList><TabsTrigger value="profile">Profile</TabsTrigger><TabsTrigger value="brand">Brand</TabsTrigger><TabsTrigger value="bank">Bank rules</TabsTrigger><TabsTrigger value="strategies">Strategies</TabsTrigger><TabsTrigger value="exports">Export defaults</TabsTrigger></TabsList>
      <TabsContent value="profile"><Profile user={user} hasPassword={hasPassword} /></TabsContent>
      {(["brand", "bank", "strategies", "exports"] as const).map((tab) => (
        <TabsContent key={tab} value={tab}>
          {!canEdit && <Notice className="mt-5">Only administrators can change these settings.</Notice>}
          <fieldset disabled={!canEdit} className="min-w-0">
            {tab === "brand" && <BrandForm brand={settings.brand} />}
            {tab === "bank" && <BankRules stalenessDays={settings.stalenessDays} maxUploadMb={settings.maxUploadMb} />}
            {tab === "strategies" && <Strategies rows={strategies} />}
            {tab === "exports" && <ExportForm initial={settings.exportDefaults} />}
          </fieldset>
        </TabsContent>
      ))}
    </Tabs>
  );
}

function Profile({ user, hasPassword }: { user: { name: string; email: string; role: Role }; hasPassword: boolean }) {
  const { busy, save } = useSave();
  const [name, setName] = useState(user.name);
  const [pw, setPw] = useState({ current: "", next: "" });
  return (
    <>
      <Section title="Your details" description={`${user.email}, ${ROLE_LABELS[user.role]}`}>
        <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); void save("Name saved", "/api/auth/profile", "PATCH", { name }); }}>
          <Field label="Name" className="flex-1"><Input required value={name} autoComplete="name" onChange={(e) => setName(e.target.value)} /></Field>
          <Button type="submit" busy={busy}>Save name</Button>
        </form>
      </Section>
      <Section title={hasPassword ? "Change password" : "Set a password"} description="Other devices are signed out when you change it.">
        <form className="space-y-4" onSubmit={async (e) => { e.preventDefault(); if (await save("Password saved", "/api/auth/password", "POST", pw)) setPw({ current: "", next: "" }); }}>
          <input type="email" name="username" autoComplete="username" value={user.email} readOnly hidden />
          {hasPassword && <Field label="Current password"><Input type="password" required autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
          <Field label="New password" hint="At least 12 characters"><Input type="password" required minLength={12} autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          <Button type="submit" busy={busy}>Save password</Button>
        </form>
      </Section>
    </>
  );
}

function BrandForm({ brand }: { brand: Brand }) {
  const { busy, save } = useSave();
  const [form, setForm] = useState(brand);
  const set = (patch: Partial<Brand>) => setForm((f) => ({ ...f, ...patch }));
  const readLogo = (file: File | undefined) => {
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) { toast.error("Use a PNG or JPEG logo."); return; }
    if (file.size > 1_000_000) { toast.error("Use a logo under 1 MB."); return; }
    const reader = new FileReader();
    reader.onload = () => set({ logo: String(reader.result) });
    reader.readAsDataURL(file);
  };
  return (
    <Section title="Brand assets" description={<>{form.isPlaceholder && <Badge tone="partial" className="mb-2 whitespace-normal">Placeholder brand — confirm with OAM</Badge>}<p>Used in Word, PDF and Excel exports.</p></>}>
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save("Brand saved", "/api/settings", "PATCH", { brand: form }); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {(["primary", "accent"] as const).map((key) => (
            <Field key={key} label={key === "primary" ? "Primary color" : "Accent color"}>
              <span className="flex gap-2"><input type="color" aria-label={`Pick the ${key} color`} value={form[key]} onChange={(e) => set({ [key]: e.target.value.toUpperCase() })} className="h-9 w-12 shrink-0 rounded-md border border-line-strong bg-surface p-1" /><Input className="font-mono" value={form[key]} pattern="#[0-9A-Fa-f]{6}" onChange={(e) => set({ [key]: e.target.value })} /></span>
            </Field>
          ))}
          <Field label="Heading font"><Select value={form.headingFont} onChange={(e) => set({ headingFont: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
          <Field label="Body font" hint="Readers need the font installed to see it in Word"><Select value={form.bodyFont} onChange={(e) => set({ bodyFont: e.target.value })}>{FONTS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
        </div>
        <div>
          <p className="mb-1 text-sm font-medium">Logo</p>
          <div className="flex items-center gap-4">
            <div className="grid h-20 w-56 place-items-center rounded-md border border-line bg-surface p-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {form.logo ? <img src={form.logo} alt="Uploaded logo" className="max-h-full max-w-full object-contain" /> : <span className="text-center leading-tight" style={{ fontFamily: form.headingFont, color: form.primary }}>Oberweis<br />Asset Management</span>}
            </div>
            <div className="flex flex-col items-start gap-1.5">
              <Button asChild size="sm"><label className="cursor-pointer focus-within:outline-2 focus-within:outline-focus">Upload logo<input type="file" accept="image/png,image/jpeg" className="sr-only" onChange={(e) => readLogo(e.target.files?.[0])} /></label></Button>
              {form.logo && <Button size="sm" variant="ghost" onClick={() => set({ logo: null })}>Remove logo</Button>}
              <p className="text-xs text-ink-3">PNG or JPEG, under 1 MB. Without one, exports use this wordmark.</p>
            </div>
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={!form.isPlaceholder} onChange={(e) => set({ isPlaceholder: !e.target.checked })} />These are official OAM brand assets</label>
        <Button type="submit" variant="primary" busy={busy}>Save brand</Button>
      </form>
    </Section>
  );
}

function BankRules({ stalenessDays, maxUploadMb }: { stalenessDays: number; maxUploadMb: number }) {
  const { busy, save } = useSave();
  const [form, setForm] = useState({ stalenessDays, maxUploadMb });
  return (
    <Section title="Bank rules" description="Answers with time-sensitive content turn Aging at half the threshold and Stale past it. Firm facts use the same threshold.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void save("Bank rules saved", "/api/settings", "PATCH", form); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Staleness threshold (days)"><Input type="number" min={1} max={1095} required value={form.stalenessDays} onChange={(e) => setForm({ ...form, stalenessDays: Number(e.target.value) })} /></Field>
          <Field label="Upload size limit (MB)"><Input type="number" min={1} max={200} required value={form.maxUploadMb} onChange={(e) => setForm({ ...form, maxUploadMb: Number(e.target.value) })} /></Field>
        </div>
        <Button type="submit" variant="primary" busy={busy}>Save bank rules</Button>
      </form>
    </Section>
  );
}

function Strategies({ rows }: { rows: StrategyRow[] }) {
  const { busy, save } = useSave();
  const [name, setName] = useState("");
  return (
    <Section title="Strategies" description="Turning one off hides it from new uploads and RFPs. Existing records keep it.">
      <Table>
        <thead><tr><Th className="pl-0">Strategy</Th><Th>Benchmark label</Th><Th className="pr-0 text-right">Active</Th></tr></thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id}>
              <Td className="pl-0 align-middle font-medium">{s.name}{s.builtIn && <span className="ml-2 text-xs font-normal text-ink-3">Built in</span>}</Td>
              <Td><Input className="h-8" aria-label={`Benchmark label for ${s.name}`} defaultValue={s.benchmarkLabel ?? ""} placeholder="Not set" onBlur={(e) => { const v = e.target.value.trim(); if (v !== (s.benchmarkLabel ?? "")) void save("Benchmark label saved", `/api/settings/strategies/${s.id}`, "PATCH", { benchmarkLabel: v || null }); }} /></Td>
              <Td className="pr-0 text-right align-middle"><Checkbox aria-label={`${s.name} is active`} checked={s.active} disabled={s.builtIn || busy} onChange={(e) => void save(e.target.checked ? `${s.name} turned on` : `${s.name} turned off`, `/api/settings/strategies/${s.id}`, "PATCH", { active: e.target.checked })} /></Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <form className="mt-4 flex items-end gap-2" onSubmit={async (e) => { e.preventDefault(); if (await save(`Added ${name}`, "/api/settings/strategies", "POST", { name })) setName(""); }}>
        <Field label="New strategy" className="flex-1"><Input required value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <Button type="submit" busy={busy}><Plus aria-hidden />Add strategy</Button>
      </form>
    </Section>
  );
}

function ExportForm({ initial }: { initial: ExportDefaults }) {
  const { busy, save } = useSave();
  const [form, setForm] = useState(initial);
  const set = (patch: Partial<ExportDefaults>) => setForm((f) => ({ ...f, ...patch }));
  const contact = [["contactName", "Contact name"], ["contactTitle", "Contact title"], ["contactEmail", "Contact email"], ["contactPhone", "Contact phone"]] as const;
  return (
    <Section title="Export defaults" description="The contact block appears on every cover page. Replace each [EXAMPLE / VERIFY] value before a client-ready export.">
      <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save("Export defaults saved", "/api/settings", "PATCH", { exportDefaults: form }); }}>
        <div className="grid gap-4 sm:grid-cols-2">
          {contact.map(([key, label]) => <Field key={key} label={label}><Input value={form[key]} onChange={(e) => set({ [key]: e.target.value })} /></Field>)}
          <Field label="Address" className="sm:col-span-2"><Textarea rows={2} value={form.address} onChange={(e) => set({ address: e.target.value })} /></Field>
          <Field label="Page margins"><Select value={form.pageMarginInches} onChange={(e) => set({ pageMarginInches: e.target.value === "0.8" ? 0.8 : 1 })}><option value="1">1 inch</option><option value="0.8">0.8 inch, for page-limited responses</option></Select></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><Checkbox checked={form.sectionPageBreaks} onChange={(e) => set({ sectionPageBreaks: e.target.checked })} />Start each section on a new page</label>
        <fieldset><legend className="mb-1.5 text-sm font-medium">Appendices selected by default</legend>
          <div className="space-y-1.5">{APPENDICES.map((key) => <label key={key} className="flex items-center gap-2 text-sm"><Checkbox checked={form.appendices.includes(key)} onChange={(e) => set({ appendices: APPENDICES.filter((a) => (a === key ? e.target.checked : form.appendices.includes(a))) })} />{APPENDIX_LABELS[key]}</label>)}</div>
        </fieldset>
        <Button type="submit" variant="primary" busy={busy}>Save export defaults</Button>
      </form>
    </Section>
  );
}
