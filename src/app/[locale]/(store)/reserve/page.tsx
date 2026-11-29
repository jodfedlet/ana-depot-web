import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/page-header";
import { notFound } from "next/navigation";
import { ReserveFlow } from "@/features/reservations/reserve-flow";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/reserve">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("reserve.title"), robots: { index: false, follow: false } } : {};
}

export default async function ReservePage({ params }: PageProps<"/[locale]/reserve">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  return (
    <>
      <PageHeader size="sm" crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t("cart.title"), href: "/cart" }, { label: t("reserve.title") }]} title={t("reserve.title")} />
      <div className="container-page py-6 sm:py-10">
        <ReserveFlow />
      </div>
    </>
  );
}
