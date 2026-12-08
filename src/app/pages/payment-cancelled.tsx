import { Seo } from "@/components/seo/seo";
import { PaymentCancelledView } from "@/features/payments/payment-cancelled";

export function Component() {
  return (
    <div className="container-page max-w-3xl py-8 sm:py-12">
      <Seo noindex nofollow />
      <PaymentCancelledView />
    </div>
  );
}
