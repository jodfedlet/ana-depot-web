import { NotFoundView } from "@/components/layout/not-found-view";
import { Seo } from "@/components/seo/seo";
import { useT } from "@/i18n/provider";

/** Unknown path under a language: the storefront 404 (with its chrome, so the language selector stays available). Not indexed. */
export function Component() {
  const t = useT();
  return (
    <>
      <Seo level={1} title={t("errorPage.notFoundTitle")} noindex />
      <NotFoundView />
    </>
  );
}
