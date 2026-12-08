/**
 * The URL patterns the application answers under a language (`products`, `products/:slug`, `admin/customers/:key`, ...), read from the route table itself.
 * The build turns them into the static host's rewrite rules (dist/_redirects): only a path the app really has gets the app shell with status 200; anything else
 * under /fr or /ht gets the localized 404 shell with a REAL 404 status (no soft 404s for crawlers), and anything outside the app — /api/** first — a plain 404.
 * `:param` segments are Cloudflare `_redirects` placeholders with the same syntax. The catch-all (`*`) and the explicit `missing` page are not routes to serve.
 */
interface RouteLike { path?: string; index?: boolean; children?: RouteLike[] }

export function appRoutePatterns(routes: readonly RouteLike[]): string[] {
  const localeRoot = routes.find((r) => r.path === "/:locale");
  if (!localeRoot) throw new Error("route table has no /:locale route");
  const out = new Set<string>();
  const walk = (list: readonly RouteLike[], prefix: string) => {
    for (const r of list) {
      if (r.path === "*" || r.path === "missing") continue;
      const here = r.path ? (prefix ? `${prefix}/${r.path}` : r.path) : prefix;
      if (r.index || (r.path && !r.children?.length)) out.add(here);
      if (r.children) walk(r.children, here);
    }
  };
  walk(localeRoot.children ?? [], "");
  return [...out].sort((a, b) => Number(a.includes(":")) - Number(b.includes(":")) || a.localeCompare(b));
}
