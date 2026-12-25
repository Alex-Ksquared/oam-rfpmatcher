"use client";
import type { ReactNode } from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui";

const LABELS = { access: "Access and roles", sso: "Sign-in methods", calibration: "Calibration", usage: "AI usage", audit: "Audit log" } as const;
type Key = keyof typeof LABELS;

export function AdminTabs({ initial, ...panels }: { initial: string } & Record<Key, ReactNode>) {
  const keys = Object.keys(LABELS) as Key[];
  return (
    <Tabs defaultValue={keys.find((k) => k === initial) ?? "access"} onValueChange={(v) => window.history.replaceState(null, "", `/admin?tab=${v}`)}>
      <TabsList>{keys.map((k) => <TabsTrigger key={k} value={k}>{LABELS[k]}</TabsTrigger>)}</TabsList>
      {keys.map((k) => <TabsContent key={k} value={k} className="pt-6">{panels[k]}</TabsContent>)}
    </Tabs>
  );
}
