import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The architecture guard (scripts/check-architecture.mjs) must not only pass on this repository: it must FAIL when a rule is broken.
 * Each case builds a minimal project that satisfies every rule, adds one violation, and runs the real script on it.
 */
const script = path.resolve(import.meta.dirname, "../../scripts/check-architecture.mjs");
const wrangler = '{ "name": "x", "assets": { "directory": "./dist", "not_found_handling": "404-page" } }';
const clean: Record<string, string> = {
  "package.json": JSON.stringify({ dependencies: { react: "19", "react-router": "8" }, scripts: { build: "vite build" } }),
  "wrangler.jsonc": wrangler,
  "wrangler.dev.jsonc": wrangler,
  ".env.example": "VITE_API_BASE_URL=\nVITE_SUPABASE_PUBLISHABLE_KEY=\n",
  "src/lib/api/http.ts": "export const url = (base: string, p: string) => new URL(p, base); export const go = (u: URL) => fetch(u);",
  "src/lib/auth/supabase-browser.ts": 'import { createBrowserClient } from "@supabase/ssr"; export const c = createBrowserClient;',
  "src/core/config/env.ts": "export const raw = import.meta.env.VITE_API_BASE_URL;",
  "src/features/page.tsx": "// a comment that says fetch() is fine\nexport const P = () => null;",
};
const run = (extra: Record<string, string> = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), "arch-"));
  for (const [file, content] of Object.entries({ ...clean, ...extra })) {
    mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
    writeFileSync(path.join(dir, file), content);
  }
  try {
    const r = spawnSync("node", [script, `--root=${dir}`], { encoding: "utf8" });
    return { status: r.status, out: `${r.stdout}${r.stderr}` };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
};

describe("scripts/check-architecture.mjs", () => {
  it("accepts a project that follows every rule", () => {
    const r = run();
    expect(r.out).toContain("architecture check: OK");
    expect(r.status).toBe(0);
  });
  it.each([
    ["a Next.js dependency", { "package.json": JSON.stringify({ dependencies: { next: "16" } }) }, "dependency next"],
    ["a next/* import", { "src/features/a.tsx": 'import Link from "next/link";' }, "imports next/link"],
    ["a server directive", { "src/features/a.tsx": '"use client";\nexport const A = 1;' }, "Server Components directive"],
    ["a Next config file", { "next.config.ts": "export default {}" }, "next.config.ts"],
    ["a relative /api fetch", { "src/lib/api/http.ts": 'export const u = new URL("x", "https://a"); fetch("/api/v1/categories");' }, "relative /api request"],
    ["a baseURL of /api", { "src/features/a.ts": 'export const c = { baseURL: "/api" };' }, "relative /api request"],
    ["a request outside the API client", { "src/features/a.ts": "export const go = () => fetch(`https://x`);" }, "outside the API client"],
    ["a hardcoded API host", { "src/features/a.ts": 'export const u = "https://ana-depot-api.herokuapp.com/api/v1";' }, "hardcoded API/site host"],
    ["a VITE_ read outside env.ts", { "src/features/a.ts": "export const u = import.meta.env.VITE_API_BASE_URL;" }, "reads VITE_* directly"],
    ["a fallback origin", { "src/features/a.ts": 'const env = { apiBaseUrl: undefined as string | undefined }; export const u = env.apiBaseUrl ?? "http://localhost:8080";' }, "fallback API origin"],
    ["a token in localStorage", { "src/features/a.ts": 'localStorage.setItem("access_token", "x");' }, "writes a token"],
    ["a secret-shaped public variable", { ".env.example": "VITE_SUPABASE_SERVICE_ROLE_KEY=\n" }, "secret-shaped public variable"],
    ["a Worker script on the static host", { "wrangler.jsonc": '{ "main": "worker.js", "assets": { "directory": "./dist" } }' }, "Worker script"],
    // Regression (acceptance review 2026-12-08): the Vite build published 91 source maps; the Next.js app shipped none.
    ["a source map in the deployable output", { "dist/_redirects": "/fr/* /fr/index.html 200\n", "dist/assets/app.js": "export{};", "dist/assets/app.js.map": "{}" }, "no-public-sourcemaps"],
    // CSP (2026-12-08): production script-src is 'self' only, so the build must never publish an inline executable script or handler.
    ["'unsafe-inline' in the published script-src", { "dist/_redirects": "/fr/* /fr/index.html 200\n", "dist/_headers": "/*\n  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline'; object-src 'none'\n" }, "csp-script-src"],
    ["an inline executable script in a published page", { "dist/_redirects": "/fr/* /fr/index.html 200\n", "dist/fr/index.html": "<html><head><script>alert(1)</script></head></html>" }, "inline executable script"],
    ["an inline event handler in a published page", { "dist/_redirects": "/fr/* /fr/index.html 200\n", "dist/404.html": '<html><body><img src="x" onerror="alert(1)"></body></html>' }, "inline event handler"],
  ])("refuses %s", (_name, extra, message) => {
    const r = run(extra);
    expect(r.status).toBe(1);
    expect(r.out).toContain(message);
  });
});
