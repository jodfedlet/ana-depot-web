import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui/page-header";
import { InfoBody } from "@/features/info/info-body";
import { type InfoPageSlug, infoPages } from "@/config/site";
import { isLocale, locales } from "@/i18n/config";
import { getT } from "@/i18n/server";
import { pageMetadata } from "@/lib/seo/metadata";

export function generateStaticParams() {
  return locales.flatMap((locale) => Object.keys(infoPages).map((slug) => ({ locale, slug })));
}

export async function generateMetadata({ params }: PageProps<"/[locale]/info/[slug]">): Promise<Metadata> {
  const { locale, slug } = await params;
  const page = infoPages[slug as InfoPageSlug];
  if (!isLocale(locale) || !page) return {};
  const t = getT(locale);
  const description = slug === "how-it-works" ? t("seo.infoHowDescription") : slug === "pickup" ? t("seo.infoPickupDescription") : slug === "contact" ? t("seo.infoContactDescription") : undefined;
  // The pages still waiting for business text (returns, privacy, terms) carry no content worth indexing: they stay reachable but out of search results.
  return pageMetadata({ locale, path: `/info/${slug}`, title: t(page.key), description, noindex: page.kind === "placeholder" });
}

async function Content({ params }: Pick<PageProps<"/[locale]/info/[slug]">, "params">) {
  const { locale, slug } = await params;
  if (!isLocale(locale)) notFound();
  const page = infoPages[slug as InfoPageSlug];
  if (!page) notFound();
  const t = getT(locale);
  return (
    <>
      <PageHeader crumbs={[{ label: t("catalog.home"), href: "/" }, { label: t(page.key) }]} eyebrow={t("footer.help")} title={t(page.key)} />
      <div className="container-page max-w-3xl py-2 sm:py-6">
        <InfoBody kind={page.kind} />
      </div>
    </>
  );
}

export default function InfoPage(props: PageProps<"/[locale]/info/[slug]">) {
  return <Suspense><Content params={props.params} /></Suspense>;
}
