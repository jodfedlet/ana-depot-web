import { useParams } from "react-router";
import { CustomerDetail } from "@/features/admin/customers";
import { Seo } from "@/components/seo/seo";

export function Component() {
  const key = useParams().key ?? "";
  return (
    <>
      <Seo area="admin" title="Client / Kliyan" />
      <CustomerDetail key={key} keyParam={key} />
    </>
  );
}
