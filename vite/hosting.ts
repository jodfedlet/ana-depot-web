/**
 * The ONE description of what the static host must serve, derived from the application's route table. The application does not depend on any host's routing:
 *
 *  1. every address without a parameter (`/admin`, `/auth/login`, `/cart`, ... and their former `/fr|ht|en` forms) is a REAL FILE in dist/, so any file host
 *     that answers `/x` with `x.html` serves it with status 200 and no configuration at all;
 *  2. only addresses with a parameter (`/admin/products/:id`, `/products/:slug`, ...) need a rewrite to the app shell. Each host gets the same list in its own
 *     form: Cloudflare reads dist/_redirects; Render is given .hosting/manifest.json by scripts/render-configure.mjs;
 *  3. everything else is a real 404: dist/404.html is the application too, so an unknown address shows the localized not-found view, and a parameter address on
 *     a host whose rules are not configured still works for the visitor (with a 404 status until the rules are applied).
 */
import { LEGACY_PREFIXES } from "../src/app/router/legacy.ts";
import type { HeaderRule } from "../src/lib/security/headers.ts";

/** The document a rewrite serves (`dist/app-shell.html`). */
export const APP_SHELL = "app-shell";
export const MANIFEST_FILE = ".hosting/manifest.json";

export interface HostingPlan {
  /** Addresses that get their own file. */
  exact: string[];
  /** Address patterns (`:param`) that are rewritten to the app shell. */
  dynamic: string[];
}

export function planHosting(patterns: readonly string[], infoSlugs: readonly string[]): HostingPlan {
  // information pages are a closed list: files, not a pattern, so an unknown one stays a 404
  const canonical = patterns.filter((p) => p !== "/info/:slug");
  const exact = [...canonical.filter((p) => !p.includes(":")), ...infoSlugs.map((s) => `/info/${s}`)];
  const dynamic = canonical.filter((p) => p.includes(":"));
  const former = (paths: string[]) => LEGACY_PREFIXES.flatMap((l) => paths.map((p) => (p === "/" ? `/${l}` : `/${l}${p}`)));
  return { exact: [...new Set([...exact, ...former(exact)])], dynamic: [...dynamic, ...former(dynamic)] };
}

export const fileFor = (path: string): string => (path === "/" ? "index.html" : `${path.slice(1)}.html`);

export function matchesPattern(pattern: string, path: string): boolean {
  const a = pattern.split("/");
  const b = path.split("/");
  return a.length === b.length && a.every((s, i) => (s.startsWith(":") ? b[i] !== "" : s === b[i]));
}

/**
 * Cloudflare `_redirects`. Its rules apply even where a file exists, so every file a pattern would shadow (`/admin/products/new`, a prerendered product page)
 * first answers itself.
 */
export function cloudflareRedirects(plan: HostingPlan, files: readonly string[]): string {
  const shadowed = [...new Set(files)].filter((f) => plan.dynamic.some((p) => matchesPattern(p, f))).sort();
  const lines = [...shadowed.map((f) => `${f} ${f} 200`), ...plan.dynamic.map((p) => `${p} /${APP_SHELL} 200`)];
  return `# Generated at build time (vite/hosting.ts) from the route table. Static addresses are files; unlisted addresses are real 404s.\n${lines.join("\n")}\n`;
}

export interface HostingManifest {
  rewrites: { source: string; destination: string }[];
  headers: { path: string; name: string; value: string }[];
}

/**
 * The same rules for a host configured through its API or dashboard (Render static site): rules never override an existing file there, and there is no
 * "remove a header" form, so the framing exception for `/embed/*` is not expressible and stays out (embedding then needs a host that supports it).
 */
export function hostingManifest(plan: HostingPlan, headers: readonly HeaderRule[]): HostingManifest {
  return {
    rewrites: plan.dynamic.map((source) => ({ source, destination: `/${APP_SHELL}.html` })),
    headers: headers.filter((r) => !r.detach).flatMap((r) => r.headers.map(([name, value]) => ({ path: r.path, name, value }))),
  };
}
