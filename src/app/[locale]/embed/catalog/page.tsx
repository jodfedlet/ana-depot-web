import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { EmbedCatalog } from "@/features/embed/catalog";
import { isLocale } from "@/i18n/config";

export const metadata: Metadata = { title: "Ana Dépôt", robots: { index: false, follow: false } };

/** Storefront catalog meant to be framed by a site listed in EMBED_ALLOWED_ORIGINS. */
export default async function EmbedCatalogPage({ params }: PageProps<"/[locale]/embed/catalog">) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <main id="main" className="bg-canvas">
      <EmbedCatalog />
    </main>
  );
}
