"use client";

import { useT } from "@/i18n/provider";
import { useCardOffered } from "@/lib/api/payment-capabilities";
import { cn } from "@/lib/cn";

/** Payment is at the store, at pickup. Nothing is taken when the reservation is sent. */
export function PaymentNotice({ className }: { className?: string }) {
  const t = useT();
  const cardOffered = useCardOffered();
  return (
    <div className={cn("space-y-1", className)}>
      <p>{t(cardOffered ? "payNotice.nowCard" : "payNotice.now")}</p>
      <p className="text-ink-muted">{t("payNotice.wallets")}</p>
    </div>
  );
}
