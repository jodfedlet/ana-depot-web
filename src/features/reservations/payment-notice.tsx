"use client";

import { useT } from "@/i18n/provider";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { cn } from "@/lib/cn";

/** Payment is at the store, at pickup. Nothing is taken when the reservation is sent. */
export function PaymentNotice({ className }: { className?: string }) {
  const t = useT();
  const { mode, manualMethods, loading } = usePaymentCapabilities();
  const cardOffered = mode === "both";
  const wallets = manualMethods.length === 2 ? "payNotice.walletsBoth" : manualMethods[0] === "MONCASH" ? "payNotice.walletsMoncash" : manualMethods[0] === "NATCASH" ? "payNotice.walletsNatcash" : "payNotice.wallets";
  return (
    <div className={cn("space-y-1", className)}>
      <p>{t(cardOffered ? "payNotice.nowCard" : "payNotice.now")}</p>
      {!loading && <p className="text-ink-muted">{t(wallets)}</p>}
    </div>
  );
}
