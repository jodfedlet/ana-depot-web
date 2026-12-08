/**
 * The document head of every page, as DATA (a list of tags). One implementation feeds both:
 *  - the running app (`<Seo>`, src/components/seo/seo.tsx, writes these tags into <head> when a route renders), and
 *  - the build-time prerenderer (vite/prerender.ts, writes them into the static HTML of public routes, so crawlers that do not run JavaScript — Facebook, WhatsApp,
 *    most link previews — read real titles, descriptions, canonical URLs and Open Graph cards).
 * Pure and dependency-free (relative imports only): it is also loaded by vite.config.ts at build time.
 *
 * Rules kept from the previous release: ONE canonical URL per page (query variants never are), hreflang for both languages + x-default, Open Graph and Twitter cards,
 * `noindex` for pages that belong to one person, and no absolute URL at all when the public site origin is not configured (never guessed).
 */
import { type Locale, locales } from "../../i18n/config.ts";
import { absoluteUrl, languageAlternates } from "./site.ts";

export const SITE_NAME = "Ana Dépôt";

export interface PageSeo {
  locale: Locale;
  /** Locale-less path of the CANONICAL version of this page (`/products`, `/products/some-slug`). Omit for pages that have no canonical (private pages). */
  path?: string;
  /** Page title without the site suffix; `absoluteTitle` uses it as-is. */
  title?: string;
  absoluteTitle?: boolean;
  description?: string;
  /** Absolute https image URL of the page (a real product/category photo); never the placeholder. */
  image?: string;
  ogType?: "website" | "article" | "product";
  /** Keep the page out of search results. `follow` defaults to true for public pages and false for private ones (see `privatePage`). */
  noindex?: boolean;
  nofollow?: boolean;
  /** `admin` titles end with "· Ana Dépôt Admin" (the administration is never indexed). */
  area?: "store" | "admin";
  /** schema.org objects (already built from API data; never invented). */
  jsonLd?: Record<string, unknown>[];
}

export type HeadTag =
  | { tag: "title"; text: string }
  | { tag: "meta"; attrs: Record<string, string> }
  | { tag: "link"; attrs: Record<string, string> }
  | { tag: "jsonld"; json: string };

const OG_LOCALE: Record<Locale, string> = { fr: "fr_HT", ht: "ht_HT" };

/** `<`, `>`, `&` and the JS line separators are escaped so stored text can never close a script tag. */
export function jsonLdString(data: unknown): string {
  return JSON.stringify(data).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

export function documentTitle(seo: Pick<PageSeo, "title" | "absoluteTitle" | "area">): string {
  const suffix = seo.area === "admin" ? `${SITE_NAME} Admin` : SITE_NAME;
  if (!seo.title) return seo.area === "admin" ? `${SITE_NAME} · Admin` : SITE_NAME;
  return seo.absoluteTitle ? seo.title : `${seo.title} · ${suffix}`;
}

export function buildHead(seo: PageSeo, origin: string | null): HeadTag[] {
  const tags: HeadTag[] = [{ tag: "title", text: documentTitle(seo) }];
  if (seo.description) tags.push({ tag: "meta", attrs: { name: "description", content: seo.description } });
  const noindex = seo.noindex || seo.area === "admin";
  if (noindex) tags.push({ tag: "meta", attrs: { name: "robots", content: `noindex, ${seo.nofollow || seo.area === "admin" ? "nofollow" : "follow"}` } });
  if (seo.area === "admin") return tags;

  const url = seo.path !== undefined && !noindex ? absoluteUrl(seo.locale, seo.path, origin) : null;
  if (url) {
    tags.push({ tag: "link", attrs: { rel: "canonical", href: url } });
    const languages = languageAlternates(seo.path as string, origin);
    for (const [lang, href] of Object.entries(languages ?? {})) tags.push({ tag: "link", attrs: { rel: "alternate", hreflang: lang, href } });
  }
  const title = seo.title ?? SITE_NAME;
  const og: [string, string | undefined][] = [
    ["og:type", seo.ogType === "product" ? "product" : (seo.ogType ?? "website")],
    ["og:site_name", SITE_NAME],
    ["og:title", title],
    ["og:description", seo.description],
    ["og:locale", OG_LOCALE[seo.locale]],
    ...locales.filter((l) => l !== seo.locale).map((l): [string, string] => ["og:locale:alternate", OG_LOCALE[l]]),
    ["og:url", url ?? undefined],
    ["og:image", seo.image],
  ];
  for (const [property, content] of og) if (content) tags.push({ tag: "meta", attrs: { property, content } });
  const twitter: [string, string | undefined][] = [
    ["twitter:card", seo.image ? "summary_large_image" : "summary"],
    ["twitter:title", title],
    ["twitter:description", seo.description],
    ["twitter:image", seo.image],
  ];
  for (const [name, content] of twitter) if (content) tags.push({ tag: "meta", attrs: { name, content } });
  for (const data of seo.jsonLd ?? []) tags.push({ tag: "jsonld", json: jsonLdString(data) });
  return tags;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The tags as HTML for a static document. Every tag carries `data-seo` so the running app replaces exactly these (no duplicates). */
export function renderHeadHtml(tags: HeadTag[]): string {
  return tags
    .map((t) => {
      if (t.tag === "title") return `<title data-seo>${escapeHtml(t.text)}</title>`;
      if (t.tag === "jsonld") return `<script type="application/ld+json" data-seo>${t.json}</script>`;
      const attrs = Object.entries(t.attrs).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(" ");
      return `<${t.tag} ${attrs} data-seo>`;
    })
    .join("\n    ");
}

/** Pages that belong to one person or one session: crawlable links are fine, indexing is not. robots.txt keeps crawlers out of these prefixes too. */
export const PRIVATE_PATHS = ["/admin", "/account", "/auth", "/reserve", "/reservations", "/cart", "/search", "/payment", "/embed"] as const;
