import { AdminPageHeader } from "@/features/admin/page-header";
import { CustomerList } from "@/features/admin/customers";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

export function Component() {
  const t = useT();
  return (
    <>
      <Seo area="admin" title={t("admin.customers.title")} />
      <AdminPageHeader title={t("admin.customers.title")} description={t("admin.customers.subtitle")} />
      <CustomerList />
    </>
  );
}
