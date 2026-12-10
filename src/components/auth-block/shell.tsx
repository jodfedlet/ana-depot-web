import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { BrandMark } from "@/components/layout/wordmark";
import { WHOLESALE_ART } from "@/features/home/campaign";
import { useT } from "@/i18n/provider";

/**
 * Page wrapper shared by every auth route (the block's `flex min-h-svh items-center justify-center` shell, adapted to the store layout).
 * Ana branding around the block, never inside it: on large screens a deep-teal half states what an account is for (only real account features: the reservation
 * list, a profile that pre-fills the reservation form, and the fact that guests can still reserve); the Supabase card sits beside it. On phones the card comes FIRST
 * and the panel follows it, so signing in never needs a scroll. The panel is static text and decoration: no inputs, no auth logic.
 */
export function AuthShell({ children, footer }: { children: ReactNode; footer?: ReactNode }) {
  const t = useT();
  const points = [t("auth.shell.p1"), t("auth.shell.p2"), t("auth.shell.p3")];
  return (
    <div className="auth-block grid lg:min-h-[calc(100dvh-8rem)] lg:grid-cols-2">
      <aside aria-label={t("auth.shell.label")} className="on-deep relative order-last flex flex-col overflow-hidden bg-brand-900 text-white lg:order-first">
        <div className="relative z-10 px-4 py-8 sm:px-10 lg:px-14 lg:pt-14 xl:px-20">
          <BrandMark tone="light" className="hidden size-12 lg:block" />
          <p className="text-eyebrow text-brand-200 lg:mt-8">{t("auth.shell.eyebrow")}</p>
          <p className="text-h1 mt-3 max-w-md text-balance text-white">{t("auth.shell.title")}</p>
          <ul className="mt-6 max-w-md divide-y divide-white/15 border-y border-white/15">
            {points.map((p) => (
              <li key={p} className="text-label flex gap-3 py-3 font-normal text-brand-100">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-white" strokeWidth={3} />
                {p}
              </li>
            ))}
          </ul>
        </div>
        <img src={WHOLESALE_ART.src} srcSet={WHOLESALE_ART.srcSet} sizes="50vw" width={WHOLESALE_ART.width} height={WHOLESALE_ART.height} alt="" loading="lazy" decoding="async" className="mt-auto hidden max-h-[45%] min-h-0 w-full flex-1 object-cover object-bottom [mask-image:linear-gradient(to_bottom,transparent,black_35%)] lg:block" />
      </aside>
      <div className="flex min-w-0 items-center justify-center px-0 py-6 sm:px-6 sm:py-12">
        <div className="w-full max-w-md">{children}{footer}</div>
      </div>
    </div>
  );
}
