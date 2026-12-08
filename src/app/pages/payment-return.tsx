import { Seo } from "@/components/seo/seo";
import { PaymentReturnView } from "@/features/payments/payment-return";

/** Private, per-visitor state: never indexed. */
export function Component() {
  return (
    <div className="container-page max-w-3xl py-8 sm:py-12">
      <Seo noindex nofollow />
      <PaymentReturnView />
    </div>
  );
}
