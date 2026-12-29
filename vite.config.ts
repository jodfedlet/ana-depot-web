import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { anaBuildGuards, anaServiceWorker, anaStaticHosting } from "./vite/plugins.ts";

/**
 * Ana Dépôt web: a static single-page application (React + React Router + TanStack Query). The build output (`dist/`) is plain files served by a CDN; there is
 * no application server, no API route and no proxy. The browser calls the Spring Boot API directly at `VITE_API_BASE_URL` (src/core/config/env.ts).
 */
export default defineConfig(({ mode, isSsrBuild }) => {
  const root = import.meta.dirname;
  // The release error reports name: the commit, as Cloudflare or GitHub gives it, unless the build says otherwise.
  process.env.VITE_APP_RELEASE ||= process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA || "";
  // VITE_* + the build-only switches (PWA_VERSION, SECURITY_*, EMBED_ALLOWED_ORIGINS, PRERENDER_CATALOG). Only VITE_* reach the bundle.
  const env = { ...loadEnv(mode, root, ""), ...process.env } as Record<string, string | undefined>;
  return {
    plugins: [react(), tailwindcss(), anaBuildGuards(env), anaServiceWorker(env, root), ...(isSsrBuild ? [] : [anaStaticHosting(env, root, mode)])],
    resolve: { alias: { "@": path.resolve(root, "src") } },
    // 127.0.0.1:3000 is the origin the local Supabase stack allows for auth redirects (../ana-depot-api/dev/supabase/config.toml); E2E builds are served on :3100.
    server: { host: "127.0.0.1", port: 3000, strictPort: true },
    preview: { port: 4173 },
    build: {
      target: "es2022",
      // No public source maps (as with Next.js before): dist/ ships as-is, so a map would publish the original source and comments. Enforced by check:architecture.
      sourcemap: false,
      assetsInlineLimit: 0,
      rolldownOptions: {
        output: {
          // Stable vendor chunks (a deploy that only changes a page keeps them cached) and ONE chunk for the app code most pages share (UI primitives, i18n helpers,
          // the API client, money/format helpers): fewer, larger requests instead of dozens of 1-5 kB modules. Dictionaries and pages stay lazy, per route.
          codeSplitting: {
            groups: [
              { name: "vendor-react", test: /node_modules[\\/](react|react-dom|scheduler|react-router)[\\/]/, priority: 30 },
              { name: "vendor-supabase", test: /node_modules[\\/]@supabase[\\/]/, priority: 20 },
              { name: "vendor-query", test: /node_modules[\\/]@tanstack[\\/]/, priority: 20 },
              { name: "app-shared", test: /[\\/]src[\\/](components[\\/](ui|layout|seo)|i18n[\\/](?!messages)|lib|core|config)[\\/]/, minShareCount: 3, priority: 10 },
            ],
          },
        },
      },
    },
  };
});
