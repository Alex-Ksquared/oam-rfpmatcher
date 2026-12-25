"use client";
import { Field, Input, Select } from "@/components/ui";

export type StrategyOption = { id: string; name: string };
export type StrategyValue = { strategyId: string | null; customStrategy: string | null };

export function StrategyField({ strategies, value, onChange, hint, emptyLabel = "Read from the document" }: { emptyLabel?: string; strategies: StrategyOption[]; value: StrategyValue; onChange: (v: StrategyValue) => void; hint?: string }) {
  const custom = strategies.find((s) => s.id === value.strategyId)?.name === "Custom";
  return (
    <div className="space-y-2">
      <Field label="Strategy" hint={hint}>
        <Select value={value.strategyId ?? ""} onChange={(e) => onChange({ strategyId: e.target.value || null, customStrategy: null })}>
          <option value="">{emptyLabel}</option>
          {strategies.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </Select>
      </Field>
      {custom && <Field label="Custom strategy name"><Input value={value.customStrategy ?? ""} maxLength={100} onChange={(e) => onChange({ ...value, customStrategy: e.target.value })} /></Field>}
    </div>
  );
}
