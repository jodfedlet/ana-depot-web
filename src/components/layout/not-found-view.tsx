import { Compass } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/states";
import { useT } from "@/i18n/provider";
import { Footer } from "./footer";
import { Header } from "./header";

/**
 * 404 UI. Rendered with the storefront chrome so the language selector stays available; `embedded` renders the content only, for a page that is
 * already inside the store layout (an unknown information page, for example).
 */
export function NotFoundView({ embedded = false }: { embedded?: boolean }) {
  const t = useT();
  const body = (
    <EmptyState icon={<Compass aria-hidden />} title={t("errorPage.notFoundTitle")} description={t("errorPage.notFoundText")}>
      <ButtonLink href="/products">{t("errorPage.browse")}</ButtonLink>
      <ButtonLink href="/" variant="outline">{t("common.backToHome")}</ButtonLink>
    </EmptyState>
  );
  if (embedded) return <div className="container-page py-16">{body}</div>;
  return (
    <>
      <Header />
      <main id="main" className="container-page flex-1 py-16">{body}</main>
      <Footer />
    </>
  );
}
