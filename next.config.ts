import path from "node:path";
import type { NextConfig } from "next";
import { PHASE_PRODUCTION_BUILD } from "next/constants";
import { parseApiOrigin } from "./src/lib/api/origin";
import { validateSupabaseConfig } from "./src/lib/auth/config";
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

/** Old (removed) auth URLs -> the Supabase UI block routes. Bookmarks and old e-mails keep working; nothing renders at the old paths. */
const legacyAuthPaths: Record<string, string> = {
  "/login": "/auth/login",
  "/sign-in": "/auth/login",
  "/admin/sign-in": "/auth/login?next=%2Fadmin",
  "/register": "/auth/sign-up",
  "/sign-up": "/auth/sign-up",
  "/forgot-password": "/auth/forgot-password",
  "/reset-password": "/auth/update-password",
  "/verify-email": "/auth/login",
};

securityWarnings().forEach((w) => console.warn(`[security] ${w}`));
seoWarnings().forEach((w) => console.warn(`[seo] ${w}`));

/** Names the service worker's caches (src/app/sw.js/route.ts): one value per build, so a new build replaces the old caches. Pin with PWA_VERSION. */
const pwaVersion = process.env.PWA_VERSION || Date.now().toString(36);

const nextConfig: NextConfig = {
  env: { PWA_VERSION: pwaVersion },
  // The floating "N" route indicator of `next dev` is not part of Ana Dépôt's interface. Real compile/runtime errors still raise the error overlay (and the terminal), which is a separate feature.
  devIndicators: false,
  async headers() {
    return securityHeaders();
  },
  async redirects() {
    return Object.entries(legacyAuthPaths).flatMap(([from, to]) => [
      { source: from, destination: to, permanent: false },
      { source: `/:locale(fr|ht)${from}`, destination: `/:locale${to}`, permanent: false },
    ]);
  },
  // `cacheComponents` and `partialPrefetching` are deliberately NOT enabled: OpenNext lists Cache Components as not fully supported on Cloudflare Workers, and they previously broke
  // storefront navigation (expired static entries answered 500 "Worker's code had hung"; the home page hydrated with React error #419). The frontend no longer caches server-fetched
  // catalog data. Details and evidence: docs/cloudflare-deployment.md, section 6. `scripts/check-no-cache-components.mjs` guards this at build time.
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
  }
  return nextConfig;
}
