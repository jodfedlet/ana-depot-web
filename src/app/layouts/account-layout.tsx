import { Outlet } from "react-router";
import { Seo } from "@/components/seo/seo";
import { AccountGate } from "@/features/account/account-gate";
import { AccountNav } from "@/features/account/account-views";
import { useLocale } from "@/i18n/provider";

/** The account area belongs to one signed-in person: never indexed. The gate is display state only; the API authorizes every request. */
export function AccountLayout() {
  const locale = useLocale();
  return (
    <div className="container-page grid gap-6 py-8 sm:py-10 lg:grid-cols-[15rem_minmax(0,1fr)] lg:gap-10">
      <Seo level={0} noindex nofollow />
      <AccountNav />
      <div className="min-w-0">
        <AccountGate locale={locale}>
          <Outlet />
        </AccountGate>
      </div>
    </div>
  );
}
