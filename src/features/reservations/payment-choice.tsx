"use client";

import { useT } from "@/i18n/provider";
import type { CheckoutChoice, ManualMethod } from "@/lib/payments/manual";
import { cn } from "@/lib/cn";

/** Shown only when the backend offers at least one of MonCash or NatCash. Pay later stays available. */
export function PaymentChoice({ methods, value, onChange }: { methods: readonly ManualMethod[]; value: CheckoutChoice; onChange: (choice: CheckoutChoice) => void }) {
  const t = useT();
  if (methods.length === 0) return null;
  const options: { id: CheckoutChoice; title: string; text: string }[] = [
    { id: "PAY_LATER", title: t("manualPay.choice.later"), text: t("manualPay.choice.laterDesc") },
    ...(methods.includes("MONCASH") ? [{ id: "MONCASH" as const, title: t("manualPay.method.MONCASH"), text: t("manualPay.choice.moncashDesc") }] : []),
    ...(methods.includes("NATCASH") ? [{ id: "NATCASH" as const, title: t("manualPay.method.NATCASH"), text: t("manualPay.choice.natcashDesc") }] : []),
  ];
  return (
    <fieldset className="space-y-3">
      <legend className="text-h3">{t("manualPay.choice.legend")}</legend>
      <p className="text-label font-normal text-ink-soft">{t("manualPay.choice.intro")}</p>
      <div className="grid gap-3">
        {options.map((option) => {
          const selected = value === option.id;
          return (
            <label key={option.id} className={cn("flex min-h-11 cursor-pointer gap-3 rounded-card border p-4", selected ? "border-brand-700 bg-brand-50" : "border-line bg-surface hover:border-line-strong")}>
              <input type="radio" name="payment-choice" className="mt-1 size-4 shrink-0 accent-brand-700" checked={selected} onChange={() => onChange(option.id)} />
              <span>
                <span className="text-label block font-semibold">{option.title}</span>
                <span className="text-caption mt-1 block font-normal text-ink-soft">{option.text}</span>
              </span>
            </label>
          );
        })}
      </div>
      {value !== "PAY_LATER" && <p className="text-caption text-ink-muted">{t("manualPay.choice.outside")}</p>}
    </fieldset>
  );
}
