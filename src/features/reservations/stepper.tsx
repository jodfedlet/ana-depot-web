
import { Check } from "lucide-react";
import { useT } from "@/i18n/provider";
import { cn } from "@/lib/cn";

export function Stepper({ steps, current, onJump }: { steps: string[]; current: number; onJump: (index: number) => void }) {
  const t = useT();
  return (
    <ol className="flex gap-1.5 sm:grid sm:grid-flow-col sm:auto-cols-fr sm:gap-3" aria-label={t("reserve.progress")}>
      {steps.map((label, i) => {
        const done = i < current;
        const active = i === current;
        const inner = (
          <>
            <span className={cn("text-figure shrink-0 text-lg", done || active ? "text-brand-700" : "text-ink-muted")}>
              {done ? <Check aria-hidden className="size-4" strokeWidth={3} /> : i + 1}
            </span>
            <span className={cn("text-label hidden sm:inline", active ? "font-semibold" : "font-normal text-ink-soft")}>{label}</span>
            <span className={cn("sm:hidden", active ? "text-caption truncate font-semibold" : "sr-only")}>{label}</span>
          </>
        );
        return (
          <li key={label} aria-current={active ? "step" : undefined} className={cn("min-w-0 border-t-4", active ? "flex-[3]" : "flex-1", done || active ? "border-brand-700" : "border-line")}>
            {done ? <button type="button" onClick={() => onJump(i)} className="inline-flex min-h-11 w-full items-center gap-2 text-left underline-offset-4 hover:underline">{inner}</button> : <span className="inline-flex min-h-11 w-full items-center gap-2">{inner}</span>}
          </li>
        );
      })}
    </ol>
  );
}
