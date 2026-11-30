import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ManualPaymentsQueue } from "@/features/admin/manual-payments";
import { Skeleton } from "@/components/ui/states";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export default async function ManualPaymentsPage({ params }: PageProps<"/[locale]/admin/manual-payments">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  return (
    <>
      <header className="mb-6"><h1 className="text-h1">{t("admin.manualPay.queueTitle")}</h1></header>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}><ManualPaymentsQueue /></Suspense>
    </>
  );
}
