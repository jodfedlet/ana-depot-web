import fs from "node:fs";
import path from "node:path";
import { type Plugin, type ResolvedConfig, createServer } from "vite";
import { buildHeadersFile, buildMetaCsp, headerRules, securityWarnings } from "../src/lib/security/headers.ts";
import { validateApiOrigin } from "../src/core/config/env.ts";
import { validateSupabaseConfig } from "../src/lib/auth/config.ts";
import { APP_SHELL, MANIFEST_FILE, cloudflareRedirects, fileFor, hostingManifest, planHosting } from "./hosting.ts";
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
 * Static hosting files, written after the bundle (the routing model is explained in vite/hosting.ts): a file for every address without a parameter (public
 * pages with their prerendered head, vite/prerender-entry.ts; the others as a `noindex` app shell), `app-shell.html` (rewrite target), `404.html` (the app),
 * `api/404.html` (no app: this site has no API and never answers an API path with the application), `_redirects`, `_headers`, `robots.txt`, `sitemap.xml`, and
 * `.hosting/manifest.json` outside dist/ for hosts configured through an API. Every page carries the CSP as a `<meta>` as well.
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
      const raw = fs.readFileSync(indexFile, "utf8");
      const metaCsp = buildMetaCsp(env);
      const charset = /<meta charset="utf-8"\s*\/?>/i;
      if (!charset.test(raw)) throw new Error('index.html must start its head with <meta charset="utf-8">: the CSP meta is inserted after it');
      const built = metaCsp ? raw.replace(charset, (m) => `${m}\n    <meta http-equiv="Content-Security-Policy" content="${metaCsp.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`) : raw;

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

      const write = (file: string, content: string) => {
        const target = path.join(outDir, file);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, content);
      };
      const plan = planHosting(result.routePatterns, result.infoSlugs);
      const prerendered = new Map(result.pages.map((p) => [p.path, p.html]));
      const shell = built.replace("<!--app-head-->", "<title data-seo>Ana Dépôt</title>");
      const privateShell = built.replace("<!--app-head-->", '<title data-seo>Ana Dépôt</title>\n    <meta name="robots" content="noindex, nofollow" data-seo>');
      const files = [...new Set([...plan.exact, ...prerendered.keys()])];
      for (const p of files) write(fileFor(p), prerendered.get(p) ?? privateShell);
      write(`${APP_SHELL}.html`, shell);
      write("404.html", result.notFoundHtml);
      write("api/404.html", result.apiNotFoundHtml);

      write("_redirects", cloudflareRedirects(plan, files));
      write("_headers", buildHeadersFile(env, false));
      const manifest = path.join(root, MANIFEST_FILE);
      fs.mkdirSync(path.dirname(manifest), { recursive: true });
      fs.writeFileSync(manifest, `${JSON.stringify(hostingManifest(plan, headerRules(env, false)), null, 2)}\n`);

      write("robots.txt", `User-Agent: *\nAllow: /\n${PRIVATE_PATHS.map((d) => `Disallow: ${d}`).join("\n")}\nDisallow: /api/\n${origin ? `\nSitemap: ${origin}/sitemap.xml\n` : ""}`);
      if (result.sitemapXml) write("sitemap.xml", result.sitemapXml);
      console.log(`[prerender] ${result.pages.length} public pages (catalog: ${result.catalog.status}, ${result.catalog.categories} categories, ${result.catalog.products} products), ${files.length} static addresses, ${plan.dynamic.length} rewrite patterns${result.sitemapXml ? ", sitemap.xml" : ", no sitemap (VITE_SITE_URL unset)"}`);
    },
  };
}
