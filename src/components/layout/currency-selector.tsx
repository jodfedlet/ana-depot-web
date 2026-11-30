"use client";

import { cn } from "@/lib/cn";
import { setDisplayCurrency, useDisplayCurrency } from "@/lib/currency/display-currency";
import { useT } from "@/i18n/provider";
import { SUPPORTED_CURRENCIES, type CurrencyCode } from "@/lib/money";

/** HTG | USD. Chooses which of a product's own prices is shown. Nothing is converted. */
export function CurrencySelector({ className }: { className?: string }) {
  const t = useT();
  const currency = useDisplayCurrency();
  const choose = (next: CurrencyCode) => {
    if (next !== currency) setDisplayCurrency(next);
  };
  return (
    <div role="group" aria-label={t("currencySwitch.label")} className={cn("inline-flex rounded-full border border-line-strong bg-surface p-0.5", className)}>
      {SUPPORTED_CURRENCIES.map((code) => (
        <button
          key={code}
          type="button"
          aria-pressed={code === currency}
          onClick={() => choose(code)}
          className={cn(
            "text-caption min-h-9 min-w-11 rounded-full px-2.5 font-semibold",
            code === currency ? "bg-brand-700 text-white" : "text-ink-soft hover:bg-sand-100 hover:text-ink",
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
