import { useParams } from "react-router";
import { NotFoundView } from "@/components/layout/not-found-view";
import { Seo } from "@/components/seo/seo";
import { PageHeader } from "@/components/ui/page-header";
import { type InfoPageSlug, infoPages } from "@/config/site";
import { InfoBody } from "@/features/info/info-body";
import { useT } from "@/i18n/provider";
import { infoDescriptionKey } from "@/lib/seo/info";

export function Component() {
  const t = useT();
  const slug = useParams().slug as InfoPageSlug;
  const page = infoPages[slug];
  if (!page) return <NotFoundInStore />;
  const descriptionKey = infoDescriptionKey(slug);
  return (
    <>
      <Seo path={`/info/${slug}`} title={t(page.key)} description={descriptionKey ? t(descriptionKey) : undefined} />
      <PageHeader crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t(page.key) }]} eyebrow={t("footer.help")} title={t(page.key)} />
      <div className="container-page py-2 sm:py-6">
        <div className="max-w-3xl">
          <InfoBody slug={slug} />
        </div>
      </div>
    </>
  );
}

/** Inside the store layout the chrome is already there: show the not-found content only. */
function NotFoundInStore() {
  return <NotFoundView embedded />;
}
