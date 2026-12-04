import { Suspense } from "react";
import { ManualPaymentReview } from "@/features/admin/manual-payment-detail";
import { Skeleton } from "@/components/ui/states";
import { locales } from "@/i18n/config";

/** One placeholder id so the route has a prerendered shell; real payments render on demand. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, id: "example" }));
}

export default function ManualPaymentPage() {
  return <Suspense fallback={<Skeleton className="h-96 w-full" />}><ManualPaymentReview /></Suspense>;
}
