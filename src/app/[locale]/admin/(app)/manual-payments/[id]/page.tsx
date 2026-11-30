import { Suspense } from "react";
import { ManualPaymentReview } from "@/features/admin/manual-payment-detail";
import { Skeleton } from "@/components/ui/states";
import { locales } from "@/i18n/config";

/** One placeholder id so the route has a prerendered shell; real payments render on demand. */
export function generateStaticParams() {
  return locales.map((locale) => ({ locale, id: "example" }));
}

async function Content({ params }: Pick<PageProps<"/[locale]/admin/manual-payments/[id]">, "params">) {
  return <ManualPaymentReview id={decodeURIComponent((await params).id)} />;
}

export default function ManualPaymentPage(props: PageProps<"/[locale]/admin/manual-payments/[id]">) {
  return <Suspense fallback={<Skeleton className="h-96 w-full" />}><Content params={props.params} /></Suspense>;
}
