import { Navigate, useLocation } from "react-router";
import { useLocale } from "@/i18n/provider";
import { withLocale } from "./locale";

/** `/fr/login?next=x` -> `/fr/auth/login?next=x` (query kept, legacy defaults such as `next=/admin` added). */
export function LegacyAuthRedirect({ from }: { from: string }) {
  const locale = useLocale();
  const { search, hash } = useLocation();
  return <Navigate to={withLocale(locale, from, search, hash)} replace />;
}
