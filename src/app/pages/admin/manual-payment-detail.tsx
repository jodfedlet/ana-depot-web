import { useParams } from "react-router";
import { ManualPaymentReview } from "@/features/admin/manual-payment-detail";
import { Seo } from "@/components/seo/seo";

export function Component() {
  const id = useParams().id ?? "";
  return (
    <>
      <Seo area="admin" />
      <ManualPaymentReview key={id} id={id} />
    </>
  );
}
