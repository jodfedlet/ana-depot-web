import { writeFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { parseApiOrigin } from "./src/lib/api/origin";
import { validateSupabaseConfig } from "./src/lib/auth/config";
import { DYNAMIC_ROUTE_SHELLS, LEGACY_AUTH_PATHS } from "./src/lib/routing/static-export-paths";
import { securityHeaders, securityWarnings } from "./src/lib/security/headers";
import { seoWarnings } from "./src/lib/seo/site";

/**
 * NEXT_PUBLIC_* values are inlined into the browser bundle at BUILD time, so a secret placed there would ship to every visitor even though the
 * runtime validator would refuse to use it. Fail the build instead (the message carries problem codes only, never the value).
 */
const supabaseCheck = validateSupabaseConfig({
  url: process.env.NEXT_PUBLIC_SUPABASE_URL,
  anonKey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
});
if (!supabaseCheck.ok && supabaseCheck.problems.includes("key_is_secret")) {
  throw new Error("Refusing to build: the public Supabase key variable holds a secret/service-role key (key_is_secret). Use the publishable/anon key; secrets must never be NEXT_PUBLIC_*.");
}

securityWarnings().forEach((w) => console.warn(`[security] ${w}`));
seoWarnings().forEach((w) => console.warn(`[seo] ${w}`));

/** Names the service worker's caches (src/app/sw.js/route.ts): one value per build, so a new build replaces the old caches. Pin with PWA_VERSION. */
const pwaVersion = process.env.PWA_VERSION || Date.now().toString(36);

const nextConfig: NextConfig = {
  images: { unoptimized: true },
  env: { PWA_VERSION: pwaVersion },
  // The floating "N" route indicator of `next dev` is not part of Ana Dépôt's interface. Real compile/runtime errors still raise the error overlay (and the terminal), which is a separate feature.
  devIndicators: false,
  turbopack: {
    // Pin the workspace root (a stray lockfile exists higher in the home directory).
    root: path.resolve(import.meta.dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

/** `next dev` has no Cloudflare Pages in front of it: the same headers, legacy auth redirects and language-less URLs are provided by Next itself (never part of the export). */
const developmentRouting: Pick<NextConfig, "headers" | "redirects" | "rewrites"> = {
  async headers() {
    return securityHeaders();
  },
  async redirects() {
    return Object.entries(LEGACY_AUTH_PATHS).flatMap(([from, to]) => [
      { source: from, destination: to, permanent: false },
      { source: `/:locale(fr|ht)${from}`, destination: `/:locale${to}`, permanent: false },
    ]);
  },
  async rewrites() {
    // a first segment that is neither a language, a Next.js internal nor a file: the root page picks the language
    return { beforeFiles: [], afterFiles: [{ source: "/:first((?!fr(?:/|$)|ht(?:/|$)|_next)[^/.]+)/:rest*", destination: "/" }], fallback: [] };
  },
};

export default function config(phase: string): NextConfig {
  if (phase === PHASE_PRODUCTION_BUILD) {
    const publicApi = parseApiOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);
    if (!publicApi) {
      throw new Error("Refusing to build: NEXT_PUBLIC_API_BASE_URL must be an HTTP(S) API origin with no path, query, fragment, or credentials.");
    }
    const site = parseApiOrigin(process.env.NEXT_PUBLIC_SITE_URL);
    if (site?.startsWith("https://") && !publicApi.startsWith("https://")) {
      throw new Error("Refusing to build: HTTPS storefront builds require an HTTPS NEXT_PUBLIC_API_BASE_URL.");
    }
    writeFileSync(
      path.join(import.meta.dirname, "public", "_pages-config.json"),
      JSON.stringify({ headers: securityHeaders(), legacyAuthPaths: LEGACY_AUTH_PATHS, dynamicRoutes: DYNAMIC_ROUTE_SHELLS }),
    );
    // Cloudflare Pages serves the generated HTML/assets directly; no Next.js server is deployed. Only the production build exports: `next dev` (which
    // refuses any parameter outside `generateStaticParams` when `output` is "export") keeps serving real product, category and reservation URLs.
    return { ...nextConfig, output: "export" };
  }
  return { ...nextConfig, ...developmentRouting };
}
