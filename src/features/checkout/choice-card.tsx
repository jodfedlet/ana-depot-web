import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

/** One option of a radio group set as a card: the whole card is the control. */
export function ChoiceCard({ name, checked, onSelect, icon, title, children }: { name: string; checked: boolean; onSelect: () => void; icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <label className={cn("flex min-h-11 cursor-pointer items-start gap-3 rounded-card border bg-surface p-4 transition-colors", checked ? "border-brand-700 ring-2 ring-brand-700" : "border-line-strong hover:border-ink")}>
      <input type="radio" name={name} className="mt-1 size-4 shrink-0 accent-brand-700" checked={checked} onChange={onSelect} />
      <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-t-full", checked ? "bg-brand-700 text-white" : "bg-brand-100 text-brand-800")}>{icon}</span>
      <span className="min-w-0">
        <span className="text-label block font-semibold">{title}</span>
        <span className="text-caption mt-0.5 block font-normal text-ink-soft">{children}</span>
      </span>
    </label>
  );
}
