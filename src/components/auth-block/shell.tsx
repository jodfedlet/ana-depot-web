"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { useT } from "@/i18n/provider";

/**
 * Page wrapper shared by every auth route (the block's `flex min-h-svh items-center justify-center` shell, adapted to the store layout).
 * Ana branding around the block, never inside it: on large screens a deep-teal panel states what an account is for (only real account features: the reservation
 * list, a profile that pre-fills the reservation form, and the fact that guests can still reserve); the Supabase card sits beside it. On phones the card comes FIRST
 * and the panel follows it, so signing in never needs a scroll. The panel is static text: no inputs, no auth logic.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const t = useT();
  const points = [t("auth.shell.p1"), t("auth.shell.p2"), t("auth.shell.p3")];
  return (
    <div className="auth-block container-page py-8 sm:py-12 lg:py-16">
      <div className="mx-auto grid max-w-5xl items-stretch gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-0">
        <aside aria-label={t("auth.shell.label")} className="order-last rounded-panel bg-brand-900 p-6 text-white sm:p-8 lg:order-first lg:rounded-r-none lg:p-12">
          <div className="flex h-full flex-col">
            <p className="hidden items-center gap-2.5 lg:inline-flex">
              <span aria-hidden className="grid size-9 place-items-center rounded-md bg-white font-display text-[0.85rem] font-semibold tracking-tight text-brand-800 after:content-['AD']" />
              <span className="font-display text-[1.375rem] leading-none tracking-tight">Ana Dépôt</span>
            </p>
            <p className="text-eyebrow text-brand-200 lg:mt-14">{t("auth.shell.eyebrow")}</p>
            <p className="text-h1 mt-3 max-w-md text-balance text-white">{t("auth.shell.title")}</p>
            <ul className="mt-6 space-y-3.5 lg:mt-8">
              {points.map((p) => (
                <li key={p} className="text-label flex gap-3 font-normal text-brand-100">
                  <span aria-hidden className="mt-px grid size-5 shrink-0 place-items-center rounded-full bg-white/15 text-white"><Check className="size-3" strokeWidth={3} /></span>
                  {p}
                </li>
              ))}
            </ul>
          </div>
        </aside>
        <div className="flex min-w-0 flex-col lg:[&>div]:flex-1 lg:[&_[data-slot=card]]:flex-1 lg:[&_[data-slot=card]]:justify-center lg:[&_[data-slot=card]]:rounded-l-none">{children}</div>
      </div>
    </div>
  );
}
