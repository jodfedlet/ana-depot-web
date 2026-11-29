import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { CartView } from "@/features/cart/cart-view";
import { isLocale } from "@/i18n/config";
import { getT } from "@/i18n/server";

export async function generateMetadata({ params }: PageProps<"/[locale]/cart">): Promise<Metadata> {
  const { locale } = await params;
  return isLocale(locale) ? { title: getT(locale)("cart.title"), robots: { index: false, follow: false } } : {};
}

export default async function CartPage({ params }: PageProps<"/[locale]/cart">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const t = getT(locale);
  return (
    <>
      <PageHeader size="sm" crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t("cart.title") }]} title={t("cart.title")} />
      <div className="container-page py-6 sm:py-10">
        <CartView />
      </div>
    </>
  );
}
