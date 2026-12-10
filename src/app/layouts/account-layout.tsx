import { Outlet } from "react-router";
import { Seo } from "@/components/seo/seo";
import { AccountGate } from "@/features/account/account-gate";
import { AccountNav } from "@/features/account/account-views";

/** The account area belongs to one signed-in person: never indexed. The gate is display state only; the API authorizes every request. */
export function AccountLayout() {
  return (
    <div className="container-page max-w-5xl pb-10 pt-3 sm:pt-5">
      <Seo level={0} noindex nofollow />
      <AccountNav />
      <div className="min-w-0 pt-6 sm:pt-10">
        <AccountGate>
          <Outlet />
        </AccountGate>
      </div>
    </div>
  );
}
