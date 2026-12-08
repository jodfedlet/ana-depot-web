/**
 * Build-time static prerendering of PUBLIC routes (loaded by vite/plugins.ts through Vite's SSR module loader, so it reuses the app's own SEO, dictionary and
 * catalog-mapping code). It writes each page's real <head> (title, description, canonical, hreflang, Open Graph, Twitter, JSON-LD) into a copy of the built
 * index.html: crawlers and link previews that do not run JavaScript (Facebook, WhatsApp, most chat apps) read correct metadata, while the body is the same
 * application shell that renders the page in the browser.
 *
 * Never a server, never at request time: it runs once per `vite build`. Product and category pages are prerendered only from what the PUBLIC API returns
 * (published, active items), with prices and availability exactly as returned — nothing is invented. The catalog step is optional (PRERENDER_CATALOG).
 */
import { appRoutePatterns } from "@/app/router/shell-paths";
import { routes } from "@/app/router/routes";
import { type InfoPageSlug, infoPages } from "@/config/site";
import { type Locale, locales } from "@/i18n/config";
import { loadStorefrontMessages } from "@/i18n/dictionaries";
import { type Messages, createT } from "@/i18n/types";
import type { CategoryDto, ProductDto } from "@/lib/api/dto";
import { pickText, toProduct } from "@/lib/api/map-catalog";
import { listCategories, searchProducts } from "@/lib/api/public";
import { type PageSeo, buildHead, renderHeadHtml } from "@/lib/seo/head";
import { infoDescriptionKey } from "@/lib/seo/info";
import { organizationJsonLd, websiteJsonLd } from "@/lib/seo/jsonld";
import { categoryPageSeo, productPageSeo } from "@/lib/seo/pages";
import { buildSitemap } from "@/lib/seo/sitemap";

export interface PrerenderedPage {
  /** Request path the page answers (`/fr/products/x`). */
  path: string;
  /** File written under dist (`fr/products/x.html`). */
  file: string;
  html: string;
}

export interface PrerenderResult {
  pages: PrerenderedPage[];
  /** dist/{fr,ht}/404.html: the localized not-found shells (noindex). */
  notFound: PrerenderedPage[];
  /** dist/404.html: the plain bilingual not-found page for paths outside the app (`/api/**`, unknown files); no JavaScript. Same texts as the app's not-found view. */
  rootNotFoundHtml: string;
  /** Every route pattern of the app under a language (src/app/router/shell-paths.ts), for the static host's rewrite rules. */
  routePatterns: string[];
  sitemapXml: string | null;
  warnings: string[];
  catalog: { categories: number; products: number; status: "off" | "ok" | "failed" | "truncated" };
}

/** Cloudflare static assets accept 2,000 static redirect/rewrite rules; each prerendered page needs one. Keep room for the fixed rules. */
export const MAX_PRERENDERED_PAGES = 1800;
const PAGE_SIZE = 50;

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function inject(template: string, locale: Locale, seo: PageSeo, origin: string | null): string {
  const head = renderHeadHtml(buildHead(seo, origin));
  const noscript = seo.title || seo.description ? `<noscript><h1>${escapeHtml(seo.title ?? "Ana Dépôt")}</h1>${seo.description ? `<p>${escapeHtml(seo.description)}</p>` : ""}</noscript>` : "";
  return template
    .replace(/<html lang="[^"]*"/, `<html lang="${locale}"`)
    .replace("<!--app-head-->", head)
    .replace('<div id="root"', `${noscript}<div id="root"`);
}

const fileFor = (path: string) => `${path.replace(/^\//, "")}.html`;

async function fetchCatalog(signal: AbortSignal): Promise<{ categories: CategoryDto[]; products: ProductDto[]; truncated: boolean }> {
  const categories = await listCategories({ signal });
  const products: ProductDto[] = [];
  const cap = Math.floor(MAX_PRERENDERED_PAGES / locales.length) - categories.length - 16;
  let truncated = false;
  for (let page = 1; ; page++) {
    const result = await searchProducts({ page }, PAGE_SIZE, { signal });
    products.push(...result.items);
    if (products.length >= cap) { truncated = result.totalPages > page || products.length > cap; products.length = Math.min(products.length, cap); break; }
    if (page >= result.totalPages) break;
  }
  return { categories, products, truncated };
}

export async function prerender({ template, origin, catalog }: { template: string; origin: string | null; catalog: "off" | "auto" | "required" }): Promise<PrerenderResult> {
  const warnings: string[] = [];
  const pages: PrerenderedPage[] = [];
  let data: { categories: CategoryDto[]; products: ProductDto[] } = { categories: [], products: [] };
  let status: PrerenderResult["catalog"]["status"] = "off";

  if (catalog !== "off") {
    try {
      const fetched = await fetchCatalog(AbortSignal.timeout(60_000));
      data = fetched;
      status = fetched.truncated ? "truncated" : "ok";
      if (fetched.truncated) warnings.push(`catalog prerender truncated to ${fetched.products.length} products (static rule limit); the remaining product pages still render in the browser`);
    } catch (e) {
      if (catalog === "required") throw new Error(`PRERENDER_CATALOG=required but the public catalog could not be read from the API: ${(e as Error).message}`);
      status = "failed";
      warnings.push(`catalog prerender skipped: the public catalog could not be read from the API at build time (${(e as { problem?: { code?: string } }).problem?.code ?? (e as Error).message}). Product/category pages keep generic metadata until the next build.`);
    }
  }

  const notFoundText = {} as Record<Locale, { title: string; text: string; browse: string }>;
  for (const locale of locales) {
    const messages = (await loadStorefrontMessages(locale)) as unknown as Messages;
    const t = createT(messages, locale);
    notFoundText[locale] = { title: t("errorPage.notFoundTitle"), text: t("errorPage.notFoundText"), browse: t("errorPage.browse") };
    const add = (path: string, seo: Omit<PageSeo, "locale">) => {
      const full = path === "/" ? `/${locale}` : `/${locale}${path}`;
      pages.push({ path: full, file: fileFor(full), html: inject(template, locale, { ...seo, locale }, origin) });
    };

    add("/", { path: "/", title: "Ana Dépôt", absoluteTitle: true, description: t("site.description"), jsonLd: [organizationJsonLd(origin), websiteJsonLd(locale, origin)] });
    add("/products", { path: "/products", title: t("seo.catalogTitle"), description: t("seo.catalogDescription") });
    for (const slug of Object.keys(infoPages) as InfoPageSlug[]) {
      const key = infoDescriptionKey(slug);
      add(`/info/${slug}`, { path: `/info/${slug}`, title: t(infoPages[slug].key), description: key ? t(key) : undefined });
    }
    const names = new Map(data.categories.map((c) => [c.slug, pickText(c.name, locale)]));
    for (const c of data.categories) {
      add(`/categories/${c.slug}`, categoryPageSeo({ slug: c.slug, name: pickText(c.name, locale), description: pickText(c.description, locale), image: c.imageUrl }, locale, t, origin));
    }
    for (const dto of data.products) {
      const product = toProduct(dto, locale, undefined, names.get(dto.categorySlug));
      if (product) add(`/products/${product.slug}`, productPageSeo(product, locale, t, origin));
    }
  }

  const entries = buildSitemap({ categories: data.categories, products: data.products }, origin);
  const sitemapXml = entries.length
    ? `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${entries
        .map((e) => `  <url>\n    <loc>${escapeHtml(e.url)}</loc>\n${Object.entries(e.alternates?.languages ?? {}).map(([l, href]) => `    <xhtml:link rel="alternate" hreflang="${l}" href="${escapeHtml(href)}"/>`).join("\n")}\n  </url>`)
        .join("\n")}\n</urlset>\n`
    : null;

  // The localized 404 shells (served by the static host with a 404 status for unknown paths under a language): the app boots and shows its not-found view.
  const notFound = locales.map((locale) => ({
    path: `/${locale}/404`,
    file: `${locale}/404.html`,
    html: template.replace('<html lang="fr"', `<html lang="${locale}"`).replace("<!--app-head-->", renderHeadHtml(buildHead({ locale, title: notFoundText[locale].title, noindex: true }, origin))),
  }));
  const rootNotFoundHtml = renderRootNotFound(notFoundText);

  return { pages, notFound, rootNotFoundHtml, routePatterns: appRoutePatterns(routes), sitemapXml, warnings, catalog: { categories: data.categories.length, products: data.products.length, status } };
}

/** The plain 404 page (no app, no script): both languages, texts from the dictionaries (`errorPage.*`), styled by the offline notice's stylesheet. */
export function renderRootNotFound(text: Record<Locale, { title: string; text: string; browse: string }>): string {
  const section = (l: Locale, first: boolean) =>
    `${first ? "<h1" : `<h2 lang="${l}"`}>${escapeHtml(text[l].title)}${first ? "</h1>" : "</h2>"}\n<p${first ? "" : ` lang="${l}"`}>${escapeHtml(text[l].text)}</p>\n<p${first ? "" : ` lang="${l}"`}><a href="/${l}/products">${escapeHtml(text[l].browse)}</a></p>`;
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(text.fr.title)} · ${escapeHtml(text.ht.title)} — Ana Dépôt</title>
<link rel="stylesheet" href="/offline.css">
</head>
<body>
<main class="offline">
${section("fr", true)}
<hr>
${section("ht", false)}
</main>
</body>
</html>
`;
}
