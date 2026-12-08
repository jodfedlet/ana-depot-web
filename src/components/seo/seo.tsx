import { useEffect, useId } from "react";
import { useLocale } from "@/i18n/provider";
import { type HeadTag, type PageSeo, buildHead } from "@/lib/seo/head";
import { siteOrigin } from "@/lib/seo/site";

/**
 * Head manager. Each mounted `<Seo>` registers its tags with a `level` (0 = layout default, 1 = page, 2 = data-driven page detail such as a loaded product);
 * the highest level wins (the most recent on a tie), and unmounting restores what is underneath. The tags are written into <head> marked `data-seo`, replacing any
 * marked tags already there — including the ones the build prerendered into the static HTML — so the head never holds two titles or two canonicals.
 */
interface Entry { id: string; level: number; order: number; tags: HeadTag[] }
const entries = new Map<string, Entry>();
let counter = 0;

function apply(): void {
  if (typeof document === "undefined") return;
  const top = [...entries.values()].sort((a, b) => b.level - a.level || b.order - a.order)[0];
  if (!top) return;
  document.head.querySelectorAll("[data-seo]").forEach((el) => el.remove());
  for (const t of top.tags) {
    if (t.tag === "title") {
      // Never assign document.title here: with no <title> left it would create a second, unmarked element. The marked one IS the document title.
      document.head.querySelectorAll("title").forEach((el) => el.remove());
      const el = document.createElement("title");
      el.textContent = t.text;
      el.setAttribute("data-seo", "");
      document.head.appendChild(el);
      continue;
    }
    const el = document.createElement(t.tag === "jsonld" ? "script" : t.tag);
    if (t.tag === "jsonld") {
      el.setAttribute("type", "application/ld+json");
      el.textContent = t.json; // text, never parsed as HTML
    } else for (const [k, v] of Object.entries(t.attrs)) el.setAttribute(k, v);
    el.setAttribute("data-seo", "");
    document.head.appendChild(el);
  }
}

export type SeoProps = Omit<PageSeo, "locale"> & { level?: number };

export function Seo({ level = 1, ...seo }: SeoProps) {
  const locale = useLocale();
  const id = useId();
  const key = JSON.stringify(seo);
  useEffect(() => {
    const tags = buildHead({ ...(JSON.parse(key) as Omit<PageSeo, "locale">), locale }, siteOrigin());
    entries.set(id, { id, level, order: ++counter, tags });
    apply();
    return () => {
      entries.delete(id);
      apply();
    };
  }, [id, key, level, locale]);
  return null;
}
