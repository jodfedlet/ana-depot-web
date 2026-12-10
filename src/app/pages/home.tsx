import { Seo } from "@/components/seo/seo";
import { HomeCatalogSections, Hero, StepsStrip } from "@/features/home/sections";
import { useT } from "@/i18n/provider";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/jsonld";
import { siteOrigin } from "@/lib/seo/site";

export function Component() {
  const t = useT();
  const origin = siteOrigin();
  return (
    <>
      {/* The home title is the site name alone. */}
      <Seo path="/" title="Ana Dépôt" absoluteTitle description={t("site.description")} jsonLd={[organizationJsonLd(origin), websiteJsonLd(origin)]} />
      <Hero />
      <StepsStrip />
      <HomeCatalogSections />
    </>
  );
}
