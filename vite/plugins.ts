import fs from "node:fs";
import path from "node:path";
import { type Plugin, type ResolvedConfig, createServer } from "vite";
import { buildHeadersFile, securityWarnings } from "../src/lib/security/headers.ts";
import { validateApiOrigin } from "../src/core/config/env.ts";
import { validateSupabaseConfig } from "../src/lib/auth/config.ts";
import { BARE_APP_SEGMENTS, LEGACY_AUTH_PATHS } from "../src/app/router/locale.ts";
import { PRIVATE_PATHS } from "../src/lib/seo/head.ts";
import { seoWarnings, siteOrigin } from "../src/lib/seo/site.ts";

type Env = Record<string, string | undefined>;
const flag = (v: string | undefined) => /^(1|true|yes)$/i.test(v?.trim() ?? "");

/**
 * Refuses to build a bundle that would call the wrong backend or leak a secret (VITE_* values are PUBLIC: inlined into every visitor's browser).
 *  - `VITE_API_BASE_URL`: required, an http(s) ORIGIN (no /api/v1 path), HTTPS in production (loopback http only with VITE_ALLOW_LOOPBACK_HTTP_API=true, for the
 *    local E2E stack), never the storefront's own origin. There is no relative-URL or same-origin fallback anywhere.
 *  - the Supabase public key must not be a secret / service-role key.
 *  - leftover NEXT_PUBLIC_* variables are reported: they are no longer read.
 */
export function anaBuildGuards(env: Env): Plugin {
  return {
    name: "ana:build-guards",
    apply: "build",
    configResolved(config: ResolvedConfig) {
      const production = config.mode === "production" || config.isProduction;
      const api = validateApiOrigin(env.VITE_API_BASE_URL, { production, siteOrigin: env.VITE_SITE_URL || null, allowLoopbackHttp: flag(env.VITE_ALLOW_LOOPBACK_HTTP_API) });
      if (!api.ok) throw new Error(`Refusing to build: ${api.problem.message} (${api.problem.code})`);
      const supabase = validateSupabaseConfig({ url: env.VITE_SUPABASE_URL, anonKey: env.VITE_SUPABASE_PUBLISHABLE_KEY || env.VITE_SUPABASE_ANON_KEY });
      if (!supabase.ok && supabase.problems.includes("key_is_secret")) {
        throw new Error("Refusing to build: the public Supabase key variable holds a secret/service-role key (key_is_secret). Use the publishable/anon key; secrets must never be VITE_*.");
      }
      for (const [name, value] of Object.entries(env)) {
        if (name.startsWith("VITE_") && /^sb_secret_/.test(value ?? "")) throw new Error(`Refusing to build: ${name} holds a Supabase secret key; VITE_* values ship to every browser.`);
      }
      const legacy = Object.keys(process.env).filter((k) => k.startsWith("NEXT_PUBLIC_"));
      if (legacy.length) config.logger.warn(`[config] NEXT_PUBLIC_* variables are no longer read (found: ${legacy.join(", ")}). Rename them to VITE_* (docs/deployment.md).`);
      if (!supabase.ok) config.logger.warn(`[auth] Supabase configuration incomplete (${supabase.problems.join(", ")}): sign-in screens will show "unavailable".`);
      for (const w of [...securityWarnings(env, production), ...seoWarnings({ VITE_SITE_URL: env.VITE_SITE_URL, NODE_ENV: production ? "production" : "development" })]) config.logger.warn(`[build] ${w}`);
    },
  };
}

/**
 * `/sw.js`: the service worker, assembled at BUILD time from `src/pwa/policy.js` (pure, unit-tested cache rules) + `src/pwa/sw.js` with a configuration header.
 * `PWA_VERSION` (new for every build unless pinned) names the caches, so a new build = new caches, and the old ones are deleted when the new worker activates.
 */
export function anaServiceWorker(env: Env, root: string): Plugin {
  const version = env.PWA_VERSION?.trim() || Date.now().toString(36);
  const originOf = (v: string) => { try { return new URL(v).origin; } catch { return null; } };
  return {
    name: "ana:service-worker",
    apply: "build",
    generateBundle() {
      const config = { version, assetOrigins: (env.VITE_ASSET_ORIGINS ?? "").split(",").map((o) => originOf(o.trim())).filter((o): o is string => !!o), apiOrigin: originOf(env.VITE_API_BASE_URL ?? "") ?? "" };
      const read = (f: string) => fs.readFileSync(path.join(root, "src/pwa", f), "utf8");
      this.emitFile({ type: "asset", fileName: "sw.js", source: `/* Ana Dépôt service worker — generated at build time; edit src/pwa/*.js */\nconst ANA_SW = ${JSON.stringify(config)};\n${read("policy.js")}\n${read("sw.js")}` });
    },
  };
}

/**
 * Static hosting files, written after the bundle: prerendered public pages (vite/prerender-entry.ts), `_redirects` (which paths serve the application shell),
 * `_headers` (security and cache headers), `robots.txt`, `sitemap.xml`, `404.html` (plain) and `{fr,ht}/404.html` (localized app shells).
 *
 * `_redirects` (Cloudflare static assets, `html_handling: auto-trailing-slash`, `not_found_handling: 404-page`):
 *   1. every prerendered page answers ITSELF (identity rule), so the splat rules below do not shadow its file;
 *   2. every route of the app under /fr and /ht (read from src/app/router/routes.tsx, `:param` placeholders included) and the bare application paths
 *      (`/products`, `/login`, ...: redirected to a language by the app) serve the app shell (`/`, status 200);
 *   3. EVERYTHING ELSE is a real 404: an unknown page under a language gets dist/{fr,ht}/404.html (the app shell, noindex: it shows the localized not-found
 *      view), and every other path — `/api/**` in particular — the plain dist/404.html: the static site has no API, never proxies one, and never answers an
 *      API path with the app.
 */
export function anaStaticHosting(env: Env, root: string, mode: string): Plugin {
  let outDir = "dist";
  return {
    name: "ana:static-hosting",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const production = mode === "production";
      const origin = siteOrigin({ VITE_SITE_URL: env.VITE_SITE_URL, NODE_ENV: production ? "production" : "development" });
      const indexFile = path.join(outDir, "index.html");
      const built = fs.readFileSync(indexFile, "utf8");

      const server = await createServer({ root, mode, configFile: path.join(root, "vite.config.ts"), logLevel: "error", server: { middlewareMode: true, hmr: false, ws: false }, appType: "custom", optimizeDeps: { noDiscovery: true } });
      let result: Awaited<ReturnType<typeof import("./prerender-entry").prerender>>;
      try {
        const mod = (await server.ssrLoadModule("/vite/prerender-entry.ts")) as typeof import("./prerender-entry");
        const catalog = (env.PRERENDER_CATALOG?.trim() || "auto") as "off" | "auto" | "required";
        result = await mod.prerender({ template: built, origin, catalog });
      } finally {
        await server.close();
      }
      for (const w of result.warnings) console.warn(`[prerender] ${w}`);
      for (const page of result.pages) {
        const file = path.join(outDir, page.file);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, page.html);
      }
      // The generic shell: no page-specific head (the app writes it), and not indexable as such.
      fs.writeFileSync(indexFile, built.replace("<!--app-head-->", "<title data-seo>Ana Dépôt</title>"));
      fs.writeFileSync(path.join(outDir, "404.html"), result.rootNotFoundHtml);

      for (const page of result.notFound) fs.writeFileSync(path.join(outDir, page.file), page.html);
      // Exact rules first, then placeholders, then splats (Cloudflare evaluates in order; exact rules are the fast path). Under a language, ONLY the app's own
      // routes (read from the route table) get the shell: an unknown /fr/... path falls through to dist/fr/404.html with a real 404 status.
      const prerendered = new Set(result.pages.map((p) => p.path));
      const localized = (pattern: string) => ["fr", "ht"].map((l) => (pattern ? `/${l}/${pattern}` : `/${l}`)).filter((p) => !prerendered.has(p)).map((p) => `${p} / 200`);
      const exact = result.routePatterns.filter((p) => !p.includes(":"));
      const dynamic = result.routePatterns.filter((p) => p.includes(":"));
      const shellRules = [
        ...result.pages.map((p) => `${p.path} ${p.path} 200`),
        "/ / 200",
        ...exact.flatMap(localized),
        ...BARE_APP_SEGMENTS.map((s) => `/${s} / 200`),
        ...Object.keys(LEGACY_AUTH_PATHS).filter((p) => !BARE_APP_SEGMENTS.includes(p.slice(1) as never)).map((p) => `${p} / 200`),
        ...dynamic.flatMap(localized),
        // Bare paths exist only to be redirected to a language by the app (bookmarks, old links).
        ...BARE_APP_SEGMENTS.map((s) => `/${s}/* / 200`),
      ];
      fs.writeFileSync(path.join(outDir, "_redirects"), `# Generated at build time (vite/plugins.ts) from the route table. Unlisted paths are real 404s: /fr/** and /ht/** get the localized 404 shell, /api/** and everything else the plain 404.\n${[...new Set(shellRules)].join("\n")}\n`);
      fs.writeFileSync(path.join(outDir, "_headers"), buildHeadersFile(env, false));

      const disallow = PRIVATE_PATHS.flatMap((p) => [p, `/fr${p}`, `/ht${p}`]);
      fs.writeFileSync(path.join(outDir, "robots.txt"), `User-Agent: *\nAllow: /\n${disallow.map((d) => `Disallow: ${d}`).join("\n")}\nDisallow: /api/\n${origin ? `\nSitemap: ${origin}/sitemap.xml\n` : ""}`);
      if (result.sitemapXml) fs.writeFileSync(path.join(outDir, "sitemap.xml"), result.sitemapXml);
      console.log(`[prerender] ${result.pages.length} public pages (catalog: ${result.catalog.status}, ${result.catalog.categories} categories, ${result.catalog.products} products)${result.sitemapXml ? ", sitemap.xml" : ", no sitemap (VITE_SITE_URL unset)"}`);
    },
  };
}

/**
 * The static host's 404 (`not_found_handling: 404-page`): a plain bilingual page that does NOT boot the application. It answers paths the site does not have —
 * `/api/**` above all (the API lives on its own origin; this host never answers an API path with the app) and mistyped asset URLs. Unknown pages UNDER a language
 * (`/fr/xyz`) are not 404s here: they get the app shell and the app shows its own localized not-found view.
 */
