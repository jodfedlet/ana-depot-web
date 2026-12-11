import { Banknote, CreditCard, Smartphone, Truck } from "lucide-react";
import type { CheckoutMethod } from "@/lib/payments/methods";

const ICONS = { STRIPE_CHECKOUT: CreditCard, MONCASH: Smartphone, NATCASH: Smartphone, CASH_ON_DELIVERY: Truck, CASH_AT_PICKUP: Banknote } as const;

export function MethodIcon({ method, className = "size-5" }: { method: CheckoutMethod; className?: string }) {
  const Icon = ICONS[method];
  return <Icon aria-hidden className={className} />;
}
