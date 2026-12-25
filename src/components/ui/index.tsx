"use client";
import { cva, type VariantProps } from "class-variance-authority";
import { LoaderCircle, X } from "lucide-react";
import { Dialog as D, DropdownMenu as M, Popover as P, Slot, Tabs as T, Tooltip as TT } from "radix-ui";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

const button = cva(
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        primary: "bg-navy text-white hover:bg-navy-hover",
        secondary: "border border-line-strong bg-surface text-ink hover:bg-canvas",
        ghost: "text-ink-2 hover:bg-sunken hover:text-ink",
        danger: "bg-danger text-white hover:bg-danger/90",
        link: "text-focus underline-offset-2 hover:underline",
      },
      size: { sm: "h-7 px-2.5 text-xs", md: "h-9 px-3.5 text-sm", icon: "size-8", inline: "h-auto p-0 text-sm" },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);
export type ButtonProps = ComponentProps<"button"> & VariantProps<typeof button> & { asChild?: boolean; busy?: boolean };
/** Icon-only buttons need an aria-label. */
export function Button({ className, variant, size, asChild, busy, children, disabled, type, ...props }: ButtonProps) {
  if (asChild) return <Slot.Root className={cn(button({ variant, size }), className)} {...props}>{children}</Slot.Root>;
  return (
    <button type={type ?? "button"} className={cn(button({ variant, size }), className)} disabled={disabled || busy} aria-busy={busy || undefined} {...props}>
      {busy && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

const control = "w-full rounded-md border border-line-strong bg-surface px-3 text-sm text-ink placeholder:text-ink-3 hover:border-ink-3 disabled:bg-canvas disabled:text-ink-3";
export const Input = ({ className, ...props }: ComponentProps<"input">) => <input className={cn(control, "h-9", className)} {...props} />;
export const Textarea = ({ className, ...props }: ComponentProps<"textarea">) => <textarea className={cn(control, "min-h-20 py-2 leading-relaxed", className)} {...props} />;
export const Select = ({ className, ...props }: ComponentProps<"select">) => <select className={cn(control, "h-9 pr-8", className)} {...props} />;
export const Checkbox = ({ className, ...props }: Omit<ComponentProps<"input">, "type">) => <input type="checkbox" className={cn("size-4 shrink-0 rounded-sm accent-navy", className)} {...props} />;

export function Field({ label, hint, error, children, className }: { label: string; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1 block text-sm font-medium">{label}</span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-ink-3">{hint}</span>}
      {error && <span role="alert" className="mt-1 block text-xs text-danger">{error}</span>}
    </label>
  );
}

export type Tone = "neutral" | "navy" | "exact" | "strong" | "partial" | "weak" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-sunken text-ink-2", navy: "bg-navy-soft text-navy", exact: "bg-exact-soft text-exact", strong: "bg-strong-soft text-strong",
  partial: "bg-partial-soft text-partial", weak: "bg-weak-soft text-weak", danger: "bg-danger-soft text-danger",
};
export const Badge = ({ tone = "neutral", className, ...props }: ComponentProps<"span"> & { tone?: Tone }) => (
  <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-sm px-1.5 py-0.5 text-xs font-medium [&_svg]:size-3", TONES[tone], className)} {...props} />
);

/** Every page starts with one. `actions` sit at the right. */
export function PageHeader({ title, description, actions, back }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; back?: ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="min-w-0">
        {back && <div className="mb-1 text-sm text-ink-3">{back}</div>}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 max-w-[70ch] text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}
/** A plain bordered region. Use for tables and forms, not to box every piece of text. */
export const Panel = ({ className, ...props }: ComponentProps<"section">) => <section className={cn("rounded-lg border border-line bg-surface", className)} {...props} />;

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="px-6 py-14 text-center">
      <p className="font-medium">{title}</p>
      {children && <p className="mx-auto mt-1 max-w-[55ch] text-sm text-ink-2">{children}</p>}
      {action && <div className="mt-4 flex justify-center gap-2">{action}</div>}
    </div>
  );
}
export function Notice({ tone = "navy", title, children, className }: { tone?: Tone; title?: string; children?: ReactNode; className?: string }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={cn("rounded-md px-3.5 py-2.5 text-sm", TONES[tone], className)}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className="text-ink">{children}</div>}
    </div>
  );
}
export function Progress({ value, label, className }: { value: number; label: string; className?: string }) {
  const pct = Math.round(Math.min(1, Math.max(0, value)) * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} className={cn("h-1.5 overflow-hidden rounded-full bg-sunken", className)}>
      <div className="h-full bg-navy transition-[width] duration-500" style={{ width: `${pct}%` }} />
    </div>
  );
}

// Tables. Wrap in <Panel className="overflow-x-auto">.
export const Table = ({ className, ...props }: ComponentProps<"table">) => <table className={cn("w-full border-collapse text-sm", className)} {...props} />;
export const Th = ({ className, ...props }: ComponentProps<"th">) => <th scope="col" className={cn("whitespace-nowrap border-b border-line-strong px-3 py-2 text-left text-xs font-semibold text-ink-2", className)} {...props} />;
export const Td = ({ className, ...props }: ComponentProps<"td">) => <td className={cn("border-b border-line px-3 py-2.5 align-top", className)} {...props} />;

export function Dialog({ open, onOpenChange, title, description, children, footer, wide }: { open: boolean; onOpenChange: (open: boolean) => void; title: string; description?: string; children?: ReactNode; footer?: ReactNode; wide?: boolean }) {
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="fixed inset-0 z-40 bg-navy/35" />
        <D.Content {...(!description && { "aria-describedby": undefined })} className={cn("fixed left-1/2 top-1/2 z-50 flex max-h-[88dvh] w-[calc(100vw-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-lg bg-surface shadow-pop", wide ? "max-w-5xl" : "max-w-lg")}>
          <div className="flex items-start justify-between gap-4 px-5 pt-4">
            <div>
              <D.Title className="text-lg font-semibold">{title}</D.Title>
              {description && <D.Description className="mt-0.5 text-sm text-ink-2">{description}</D.Description>}
            </div>
            <D.Close asChild><Button variant="ghost" size="icon" aria-label="Close"><X /></Button></D.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
          {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-3">{footer}</div>}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}

export const Tabs = T.Root;
export const TabsList = ({ className, ...props }: ComponentProps<typeof T.List>) => <T.List className={cn("flex gap-5 overflow-x-auto border-b border-line", className)} {...props} />;
export const TabsTrigger = ({ className, ...props }: ComponentProps<typeof T.Trigger>) => (
  <T.Trigger className={cn("-mb-px whitespace-nowrap border-b-2 border-transparent py-2 text-sm font-medium text-ink-3 -outline-offset-2 hover:text-ink data-[state=active]:border-navy data-[state=active]:text-ink", className)} {...props} />
);
export const TabsContent = T.Content;

export const Menu = M.Root;
export const MenuTrigger = M.Trigger;
export const MenuContent = ({ className, ...props }: ComponentProps<typeof M.Content>) => (
  <M.Portal><M.Content sideOffset={4} align="end" className={cn("z-50 min-w-44 rounded-md border border-line bg-surface p-1 text-sm shadow-pop", className)} {...props} /></M.Portal>
);
export const MenuItem = ({ className, ...props }: ComponentProps<typeof M.Item>) => (
  <M.Item className={cn("flex cursor-pointer select-none items-center gap-2 rounded-sm px-2.5 py-1.5 outline-none data-[disabled]:cursor-not-allowed data-[highlighted]:bg-navy-soft data-[disabled]:opacity-50 [&_svg]:size-4", className)} {...props} />
);
export const MenuSeparator = () => <M.Separator className="my-1 h-px bg-line" />;

export const Popover = P.Root;
export const PopoverTrigger = P.Trigger;
export const PopoverContent = ({ className, ...props }: ComponentProps<typeof P.Content>) => (
  <P.Portal><P.Content sideOffset={4} align="start" className={cn("z-50 w-72 rounded-md border border-line bg-surface p-3 text-sm shadow-pop", className)} {...props} /></P.Portal>
);
/** The trigger must already have an accessible name. The tooltip only adds detail. */
export function Tooltip({ content, children }: { content: ReactNode; children: ReactNode }) {
  return (
    <TT.Provider delayDuration={250}>
      <TT.Root>
        <TT.Trigger asChild>{children}</TT.Trigger>
        <TT.Portal><TT.Content sideOffset={5} className="z-50 max-w-72 rounded-sm bg-navy px-2.5 py-1.5 text-xs leading-snug text-white">{content}</TT.Content></TT.Portal>
      </TT.Root>
    </TT.Provider>
  );
}
export const Kbd = ({ children }: { children: ReactNode }) => <kbd className="rounded-sm border border-line-strong bg-surface px-1 font-mono text-2xs text-ink-2">{children}</kbd>;
