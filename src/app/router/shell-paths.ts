/**
 * The URL patterns the application answers (`/products`, `/products/:slug`, `/admin/customers/:key`, ...), read from the route table itself. The build turns
 * them into the static host's files and rewrite rules (vite/hosting.ts): only a path the app really has gets the app with status 200; anything else is a real
 * 404 (no soft 404s). The catch-all (`*`), the explicit `missing` page and the former `/fr/*` wildcard are not routes to serve as such.
 */
interface RouteLike { path?: string; index?: boolean; children?: RouteLike[] }

export function appRoutePatterns(routes: readonly RouteLike[]): string[] {
  const root = routes.find((r) => r.path === "/");
  if (!root) throw new Error("route table has no / route");
  const out = new Set<string>();
  const walk = (list: readonly RouteLike[], prefix: string) => {
    for (const r of list) {
      if (r.path === "*" || r.path === "missing") continue;
      const here = r.path ? `${prefix}/${r.path}` : prefix;
      if (r.index || (r.path && !r.children?.length)) out.add(here || "/");
      if (r.children) walk(r.children, here);
    }
  };
  walk(root.children ?? [], "");
  return [...out].sort((a, b) => Number(a.includes(":")) - Number(b.includes(":")) || a.localeCompare(b));
}
