import { Seo } from "@/components/seo/seo";
import { PageHeader } from "@/components/ui/page-header";
import { CartView } from "@/features/cart/cart-view";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("cart.title")} noindex nofollow />
      <PageHeader size="sm" crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t("cart.title") }]} title={t("cart.title")} />
      <div className="container-page py-6 sm:py-10">
        <CartView />
      </div>
    </>
  );
}
