"use client";
import { BookOpenText, FileStack, LayoutDashboard, LogOut, Scale, Search, Settings, ShieldCheck, UserRound } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Kbd, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger, Tooltip } from "@/components/ui";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { can } from "@/lib/permissions";
import { ROLE_LABELS, type Role } from "@/lib/types";
import { CommandPalette } from "./command-palette";

const NAV = [
  { href: "/", label: "Dashboard", icon: LayoutDashboard },
  { href: "/rfps", label: "RFPs", icon: FileStack },
  { href: "/bank", label: "Q&A bank", icon: BookOpenText },
  { href: "/facts", label: "Firm facts", icon: Scale },
  { href: "/settings", label: "Settings", icon: Settings },
  { href: "/admin", label: "Admin", icon: ShieldCheck, admin: true },
];

export function Sidebar({ user, demoAi }: { user: { name: string; email: string; role: Role }; demoAi: boolean }) {
  const pathname = usePathname();
  const router = useRouter();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const items = NAV.filter((n) => !n.admin || can(user.role, "admin.access"));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPaletteOpen((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const signOut = async () => {
    await api("/api/auth/logout", { method: "POST" }).catch(() => {});
    router.replace("/login");
    router.refresh();
  };

  return (
    <aside className="flex w-14 shrink-0 flex-col border-r border-line bg-surface lg:w-52">
      <Link href="/" className="flex h-14 items-center gap-2.5 px-3.5 lg:px-4" aria-label="OAM RFP Matcher, dashboard">
        <ApertureMark />
        <span className="hidden text-[0.95rem] font-semibold leading-tight tracking-tight lg:block">OAM RFP Matcher</span>
      </Link>
      <div className="px-2.5 pb-2">
        <button type="button" onClick={() => setPaletteOpen(true)} aria-label="Search and commands" className="flex h-8 w-full items-center justify-center gap-2 rounded-md border border-line px-2 text-sm text-ink-3 hover:border-line-strong hover:text-ink-2 lg:justify-start">
          <Search className="size-4 shrink-0" aria-hidden />
          <span className="hidden flex-1 text-left lg:block">Search</span>
          <span className="hidden lg:block"><Kbd>⌘K</Kbd></span>
        </button>
      </div>
      <nav aria-label="Main" className="flex flex-1 flex-col gap-0.5 px-2.5">
        {items.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link key={href} href={href} title={label} aria-current={active ? "page" : undefined} className={cn("flex h-9 items-center justify-center gap-2.5 rounded-md px-2 text-sm lg:justify-start", active ? "bg-navy-soft font-semibold text-navy" : "text-ink-2 hover:bg-canvas hover:text-ink")}>
              <Icon className="size-[1.1rem] shrink-0" aria-hidden />
              <span className="sr-only lg:not-sr-only">{label}</span>
            </Link>
          );
        })}
      </nav>
      {demoAi && (
        <div className="px-2.5 pb-2">
          <Tooltip content="No Claude API key is configured. Extraction, scores and drafts come from built-in rules so you can try every step.">
            <p tabIndex={0} className="rounded-md bg-partial-soft px-2 py-1 text-center text-2xs font-semibold text-partial lg:text-xs">Demo AI</p>
          </Tooltip>
        </div>
      )}
      <div className="border-t border-line p-2.5">
        <Menu>
          <MenuTrigger className="flex w-full items-center justify-center gap-2.5 rounded-md p-1.5 text-left hover:bg-canvas lg:justify-start" aria-label={`Account menu for ${user.name}`}>
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-navy text-xs font-semibold text-white" aria-hidden>{initials(user.name)}</span>
            <span className="hidden min-w-0 lg:block">
              <span className="block truncate text-sm font-medium">{user.name}</span>
              <span className="block truncate text-xs text-ink-3">{ROLE_LABELS[user.role]}</span>
            </span>
          </MenuTrigger>
          <MenuContent side="top" align="start">
            <p className="max-w-60 truncate px-2.5 py-1.5 text-xs text-ink-3">{user.email}</p>
            <MenuSeparator />
            <MenuItem onSelect={() => router.push("/settings")}><UserRound aria-hidden />Profile and settings</MenuItem>
            <MenuItem onSelect={() => void signOut()}><LogOut aria-hidden />Sign out</MenuItem>
          </MenuContent>
        </Menu>
      </div>
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} routes={items.map(({ href, label }) => ({ href, label }))} />
    </aside>
  );
}

const initials = (name: string) => name.replace(/\(.*\)/, "").trim().split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export function ApertureMark({ size = 26 }: { size?: number }) {
  const at = (r: number, deg: number) => `${(32 + r * Math.cos((deg * Math.PI) / 180)).toFixed(2)} ${(32 + r * Math.sin((deg * Math.PI) / 180)).toFixed(2)}`;
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} className="shrink-0" aria-hidden>
      {Array.from({ length: 8 }, (_, i) => {
        const a = i * 45 - 90;
        return <path key={i} fill="var(--color-navy)" d={`M${at(30, a + 2)} A30 30 0 0 1 ${at(30, a + 43)} L${at(12, a + 78)} L${at(12, a + 33)} Z`} />;
      })}
    </svg>
  );
}
