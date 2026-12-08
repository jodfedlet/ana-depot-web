#!/usr/bin/env node
/**
 * Architectural regression guard for the static Vite SPA (run in CI: `npm run check:architecture`; exit 1 on any violation).
 * It encodes the migration's non-negotiable rules so they cannot silently come back:
 *   1. No Next.js / OpenNext anywhere: no dependency, no import, no config file, no server directives.
 *   2. The browser talks to Spring Boot DIRECTLY at the one configured origin: no relative `/api` request, no `baseURL: "/api"`, no hardcoded API host,
 *      no fallback origin. Only src/core/config/env.ts reads VITE_* values; only the API client and three documented call sites make network requests.
 *   3. No secret-shaped variable in the client configuration (.env.example, wrangler configs).
 *   4. Tokens stay where Supabase keeps them (cookies via @supabase/ssr): no token in localStorage/sessionStorage.
 *   5. The static host serves no API: wrangler configs have no Worker script (`main`), and the build's `_redirects` never routes /api.
 * Usage: node scripts/check-architecture.mjs [--dist=dist] [--root=.]   (dist checks run when the build output exists; --root is for its own test)
 */
import fs from "node:fs";
import path from "node:path";

const rootArg = process.argv.find((a) => a.startsWith("--root="));
const root = rootArg ? path.resolve(rootArg.slice(7)) : path.resolve(import.meta.dirname, "..");
const rel = (p) => path.relative(root, p);
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const exists = (p) => fs.existsSync(path.join(root, p));
const walk = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])) : []);
const problems = [];
const fail = (rule, where, detail) => problems.push(`[${rule}] ${where}: ${detail}`);

// ------------------------------------------------------------------ 1. no Next.js
const pkg = JSON.parse(read("package.json"));
const deps = { ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies };
for (const name of Object.keys(deps)) if (/^(next|@next\/.+|@opennextjs\/.+|eslint-config-next|@tailwindcss\/turbopack|next-.+)$/.test(name)) fail("no-next", "package.json", `dependency ${name}`);
for (const [name, cmd] of Object.entries(pkg.scripts ?? {})) if (/\bnext (dev|build|start|typegen)\b|opennextjs/.test(cmd)) fail("no-next", "package.json", `script ${name} runs ${cmd}`);
for (const f of ["next.config.ts", "next.config.js", "next.config.mjs", "open-next.config.ts", "next-env.d.ts", "src/proxy.ts", "src/middleware.ts", "src/app/[locale]"]) if (exists(f)) fail("no-next", f, "Next.js file is back");

// The guard's own test holds violations as fixture strings on purpose; every other file, tests included (a `vi.mock("next/...")` is a regression too), is scanned.
const FIXTURES = new Set([path.join(root, "src/lib/architecture.test.ts")]);
const sourceFiles = walk(path.join(root, "src")).filter((f) => /\.(tsx?|jsx?|mjs)$/.test(f) && !FIXTURES.has(f));
const production = sourceFiles.filter((f) => !/\.test\.(tsx?|mjs)$/.test(f));
const REGISTRY = path.join(root, "src/components/auth-block/ui");
for (const f of sourceFiles) {
  const code = fs.readFileSync(f, "utf8");
  for (const m of code.matchAll(/(?:from\s+|import\s*\(\s*|require\(\s*|vi\.mock\(\s*)["']((?:next|server-only|@opennextjs)(?:\/[^"']*)?)["']/g)) fail("no-next", rel(f), `imports ${m[1]}`);
  if (!f.startsWith(REGISTRY) && /^\s*["']use (client|server)["'];?\s*$/m.test(code)) fail("no-next", rel(f), "React Server Components directive (there is no server)");
  if (/\b(getServerSideProps|generateMetadata|generateStaticParams|revalidateTag|unstable_cache|NextResponse|NextRequest)\b/.test(code)) fail("no-next", rel(f), "Next.js server API");
}

// ------------------------------------------------------------------ 2. direct API origin
/** The only modules allowed to make network requests, each for a documented reason. */
const NETWORK = new Map([
  ["src/lib/api/http.ts", "the API client: every Spring Boot request, absolute URL from VITE_API_BASE_URL"],
  ["src/lib/api/admin/upload.ts", "the presigned PUT to object storage (URL issued by the backend)"],
  ["src/lib/auth/auth-methods.ts", "Supabase /auth/v1/settings (which sign-in methods are enabled)"],
  ["src/lib/pwa/busy.ts", "wraps window.fetch to know when requests are in flight (makes none itself)"],
  ["src/pwa/sw.js", "the service worker (same-origin shell and public assets only; see policy.js)"],
]);
for (const f of production) {
  const r = rel(f);
  const code = fs.readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
  if (!NETWORK.has(r) && /(?<![\w.])fetch\s*\(|\bwindow\.fetch\b|new XMLHttpRequest\b|navigator\.sendBeacon\b|new (WebSocket|EventSource)\b|\baxios\b/.test(code)) fail("direct-api", r, "makes a network request outside the API client");
  if (/fetch\s*\(\s*[`"']\/(api|v1)\//.test(code) || /baseURL\s*:\s*["'`]\/api/.test(code)) fail("direct-api", r, "relative /api request (the browser must call the absolute API origin)");
  if (/["'`]https?:\/\/[^"'`]*(herokuapp\.com|anadepot\.com|localhost:8080|127\.0\.0\.1:8080)/.test(code)) fail("direct-api", r, "hardcoded API/site host (configure VITE_API_BASE_URL / VITE_SITE_URL)");
  if (r !== "src/core/config/env.ts" && /import\.meta\.env\.VITE_|import\.meta\.env\[/.test(code)) fail("direct-api", r, "reads VITE_* directly (use appEnv() from src/core/config/env.ts)");
  if (/\bprocess\.env\b/.test(code)) fail("direct-api", r, "process.env in browser code");
  if (/NEXT_PUBLIC_/.test(code)) fail("direct-api", r, "NEXT_PUBLIC_* variable name");
  if (/apiBaseUrl\s*(\?\?|\|\|)\s*["'`]/.test(code)) fail("direct-api", r, "fallback API origin");
}
const http = read("src/lib/api/http.ts");
if (!/new URL\(/.test(http)) fail("direct-api", "src/lib/api/http.ts", "the client no longer builds absolute URLs with new URL()");

// ------------------------------------------------------------------ 3. no secret in client configuration
const SECRET_NAME = /^(?:VITE_)?[A-Z0-9_]*(SECRET|SERVICE_ROLE|PASSWORD|PRIVATE|DATABASE_URL|ACCESS_KEY)[A-Z0-9_]*\s*=/m;
for (const f of [".env.example"]) if (exists(f)) for (const line of read(f).split("\n")) if (/^VITE_/.test(line) && SECRET_NAME.test(line)) fail("no-secrets", f, `secret-shaped public variable: ${line.split("=")[0]}`);
for (const f of ["wrangler.jsonc", "wrangler.dev.jsonc"]) if (exists(f) && /"vars"\s*:\s*\{[^}]*(SECRET|SERVICE_ROLE|PASSWORD)/s.test(read(f))) fail("no-secrets", f, "secret in wrangler vars");

// ------------------------------------------------------------------ 4. tokens are not persisted by the app
for (const f of production) {
  const code = fs.readFileSync(f, "utf8");
  if (/(localStorage|sessionStorage)\.setItem\([^)]*(token|jwt|session|auth)/i.test(code)) fail("token-storage", rel(f), "writes a token/session to Web Storage (Supabase keeps it in cookies)");
}
if (!/createBrowserClient/.test(read("src/lib/auth/supabase-browser.ts"))) fail("token-storage", "src/lib/auth/supabase-browser.ts", "no longer uses @supabase/ssr createBrowserClient (cookie storage)");

// ------------------------------------------------------------------ 5. the static host serves no API
for (const f of ["wrangler.jsonc", "wrangler.dev.jsonc"]) {
  if (!exists(f)) { fail("static-host", f, "missing"); continue; }
  const c = read(f).replace(/^\s*\/\/.*$/gm, "");
  if (/"main"\s*:/.test(c)) fail("static-host", f, "a Worker script is configured (the site is static assets only)");
  if (/"(r2_buckets|durable_objects|services|kv_namespaces)"\s*:/.test(c)) fail("static-host", f, "server bindings are configured");
  if (!/"directory"\s*:\s*"\.\/dist"/.test(c)) fail("static-host", f, "assets.directory is not ./dist");
}
const distArg = process.argv.find((a) => a.startsWith("--dist="));
const dist = path.join(root, distArg ? distArg.slice(7) : "dist");
if (fs.existsSync(path.join(dist, "_redirects"))) {
  const redirects = fs.readFileSync(path.join(dist, "_redirects"), "utf8");
  if (/^\/api\b/m.test(redirects) || /^\/\*\s/m.test(redirects)) fail("static-host", "dist/_redirects", "routes /api or everything (/api must stay a real 404)");
  for (const f of walk(path.join(dist, "assets")).filter((x) => x.endsWith(".js"))) {
    const code = fs.readFileSync(f, "utf8");
    if (/fetch\(\s*["'`]\/api\//.test(code)) fail("direct-api", rel(f), "bundle contains a relative /api fetch");
    if (/_next\/|__NEXT_DATA__|next\/dist/.test(code)) fail("no-next", rel(f), "bundle contains Next.js runtime");
  }
  // Everything in dist/ is public. The Next.js app shipped no browser source maps; the static build must not publish the original source either.
  for (const f of walk(dist).filter((x) => x.endsWith(".map"))) fail("no-public-sourcemaps", rel(f), "source map in the deployable output (build.sourcemap must stay false)");
  // CSP (2026-12-08): production `script-src` has no 'unsafe-inline', which only holds while no published page carries an inline executable script or handler.
  const headersFile = path.join(dist, "_headers");
  if (fs.existsSync(headersFile)) {
    for (const m of fs.readFileSync(headersFile, "utf8").matchAll(/Content-Security-Policy:\s*([^\n]*)/g)) {
      const scriptSrc = (m[1].match(/script-src([^;]*)/) ?? ["", ""])[1];
      if (/'unsafe-inline'|'unsafe-eval'|(^|\s)\*(\s|$)/.test(scriptSrc)) fail("csp-script-src", "dist/_headers", `script-src must be 'self' only, found:${scriptSrc}`);
    }
  }
  for (const f of walk(dist).filter((x) => x.endsWith(".html"))) {
    const html = fs.readFileSync(f, "utf8");
    for (const tag of html.match(/<script\b[^>]*>/gi) ?? []) {
      if (!/\bsrc=/i.test(tag) && !/type=["']application\/(ld\+)?json["']/i.test(tag)) fail("csp-script-src", rel(f), `inline executable script ${tag} (blocked by the CSP)`);
    }
    if (/<[a-z][^>]*\son[a-z]+\s*=/i.test(html)) fail("csp-script-src", rel(f), "inline event handler attribute (blocked by the CSP)");
  }
}

if (problems.length) {
  console.error(`architecture check: ${problems.length} violation(s)\n${problems.map((p) => `  ${p}`).join("\n")}`);
  process.exit(1);
}
console.log(`architecture check: OK (${sourceFiles.length} source files${fs.existsSync(path.join(dist, "_redirects")) ? ", dist" : ""})`);
