import { Seo } from "@/components/seo/seo";
import { PageHeader } from "@/components/ui/page-header";
import { ReserveFlow } from "@/features/reservations/reserve-flow";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo title={t("reserve.title")} noindex nofollow />
      <PageHeader size="sm" crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t("cart.title"), href: "/cart" }, { label: t("reserve.title") }]} title={t("reserve.title")} />
      <div className="container-page py-6 sm:py-10">
        <ReserveFlow />
      </div>
    </>
  );
}
