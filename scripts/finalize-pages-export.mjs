#!/usr/bin/env node
/**
 * Runs after `next build` (output: "export") and writes what Cloudflare Pages needs into out/: `_headers`, `_redirects` and the localized `404.html`
 * files. Static files only: no Worker or Pages Function is generated. The inputs (security headers, legacy auth URLs, dynamic route shells) come from
 * `public/_pages-config.json`, written by next.config.ts from the same TypeScript modules the application uses.
 */
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const out = path.join(root, "out");
const configPath = path.join(root, "public", "_pages-config.json");
const LOCALES = ["fr", "ht"];

if (!fs.existsSync(path.join(out, "index.html"))) throw new Error("Static export is missing out/index.html.");
const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
const exists = (file) => fs.existsSync(path.join(out, file));

// ---- _headers -------------------------------------------------------------------------------------------------------------------------------
const rule = (source) => config.headers.find((r) => r.source === source);
const catchAll = rule("/:path*");
const embed = config.headers.find((r) => r.source.includes("/embed/"));
const isPolicy = (h) => h.key.toLowerCase().startsWith("content-security-policy");
const policy = catchAll?.headers.find(isPolicy);
const embedPolicy = embed?.headers.find(isPolicy);
if (!policy || !embedPolicy) throw new Error("Build-generated security policies are incomplete.");

const headerRules = [];
const addHeaders = (pattern, headers, detach = []) => headerRules.push([pattern, ...detach.map((key) => `  ! ${key}`), ...headers.map(({ key, value }) => `  ${key}: ${value}`)].join("\n"));

// Everything, including 404 pages and files, is unframeable and carries the policy; only the embed pages replace both.
addHeaders("/*", [...catchAll.headers.filter((h) => h.key.toLowerCase() !== "x-frame-options"), { key: "X-Frame-Options", value: "DENY" }]);
for (const prefix of ["", ...LOCALES.map((l) => `/${l}`)]) addHeaders(`${prefix}/embed/*`, [embedPolicy], [policy.key, "X-Frame-Options"]);

// Pages that belong to one person: never stored by a shared cache.
const privateSegments = config.headers
  .filter((r) => r.headers.some((h) => h.key.toLowerCase() === "cache-control" && h.value === "private, no-store"))
  .map((r) => r.source.match(/^\/:locale\(fr\|ht\)\/([^/]+)\/:path\*$/)?.[1])
  .filter(Boolean);
const noStore = [{ key: "Cache-Control", value: "private, no-store" }];
for (const segment of privateSegments) for (const prefix of ["", ...LOCALES.map((l) => `/${l}`)]) addHeaders(`${prefix}/${segment}*`, noStore);

addHeaders("/_next/static/*", [{ key: "Cache-Control", value: "public,max-age=31536000,immutable" }]);
addHeaders("/sw.js", [{ key: "Cache-Control", value: "no-cache, max-age=0, must-revalidate" }, { key: "Service-Worker-Allowed", value: "/" }]);

if (headerRules.length > 100) throw new Error(`Cloudflare Pages _headers exceeds its 100-rule limit (${headerRules.length}).`);
if (headerRules.some((block) => block.split("\n").some((line) => line.length > 2000))) throw new Error("A Cloudflare Pages _headers line exceeds 2,000 characters.");
fs.writeFileSync(path.join(out, "_headers"), `${headerRules.join("\n\n")}\n`);

// ---- _redirects (first match wins) ----------------------------------------------------------------------------------------------------------
// Cloudflare counts every rule that follows the first pattern rule (`*` or `:name`) against the small dynamic limit, so all exact rules are written first.
const exact = [];
const patterns = [];
const add = (source, destination, status) => (/\*|:[A-Za-z]/.test(source) ? patterns : exact).push(`${source} ${destination} ${status}`);

// Old authentication URLs: real HTTP redirects, as before. The unlocalized ones then reach the root page, which picks the language.
for (const [from, to] of Object.entries(config.legacyAuthPaths)) {
  add(from, to, 307);
  for (const locale of LOCALES) add(`/${locale}${from}`, `/${locale}${to}`, 307);
}

const walk = (dir) => fs.readdirSync(path.join(out, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

// A real page or payload that lives beside a dynamic segment (the list page's own payloads, `.../new`) must be served as itself, not rewritten to the shell.
for (const locale of LOCALES) {
  for (const { route, placeholder } of config.dynamicRoutes) {
    const parent = `${locale}/${route}`;
    if (!exists(`${parent}/${placeholder}.html`)) throw new Error(`Static route shell missing for /${parent}/${placeholder}.`);
    for (const file of walk(parent)) {
      const rest = file.slice(parent.length + 1);
      if (rest === `${placeholder}.html` || rest === `${placeholder}.txt` || rest.startsWith(`${placeholder}/`)) continue;
      const url = `/${file.replace(/\.html$/, "")}`;
      add(url, url, 200);
    }
  }
}

// Every other value of a dynamic segment: the shell's HTML (direct visit, refresh) and its router payloads (client-side navigation).
for (const locale of LOCALES) {
  for (const { route, placeholder } of config.dynamicRoutes) {
    const base = `/${locale}/${route}`;
    const shell = `${base}/${placeholder}`;
    add(`${base}/:param.txt`, `${shell}.txt`, 200);
    add(`${base}/:param/__next.*`, `${shell}/__next.:splat`, 200);
    add(`${base}/*`, shell, 200);
  }
}

// URLs without a language: the root page redirects in the browser (saved cookie, then browser languages, then French), keeping path and query.
const topLevel = [...new Set(LOCALES.flatMap((locale) => fs.readdirSync(path.join(out, locale), { withFileTypes: true }).map((e) => e.name.replace(/\.(html|txt)$/, ""))))]
  .filter((name) => !name.startsWith("__next") && name !== "404")
  .sort();
for (const name of topLevel) {
  add(`/${name}`, "/", 200);
  add(`/${name}/*`, "/", 200);
}
if ([...exact, ...patterns].some((line) => line.length > 1000)) throw new Error("A Cloudflare Pages _redirects rule exceeds 1,000 characters.");
if (exact.length > 2000 || patterns.length > 100) throw new Error(`Cloudflare Pages _redirects exceeds its limits (${exact.length}/2000 exact, ${patterns.length}/100 pattern rules).`);
fs.writeFileSync(path.join(out, "_redirects"), `${[...exact, ...patterns].join("\n")}\n`);

// ---- localized 404 (Pages serves the closest 404.html up the directory tree, with status 404) ---------------------------------------------------
for (const locale of LOCALES) {
  if (!exists(`${locale}/missing.html`)) throw new Error(`Static not-found page missing for /${locale}.`);
  fs.copyFileSync(path.join(out, locale, "missing.html"), path.join(out, locale, "404.html"));
}

fs.rmSync(configPath, { force: true });
fs.rmSync(path.join(out, "_pages-config.json"), { force: true });

// ---- what Pages accepts at all ---------------------------------------------------------------------------------------------------------------
const files = walk(".");
if (files.length > 20_000) throw new Error(`Cloudflare Pages (free plan) accepts 20,000 files per deployment; this export has ${files.length}.`);
const oversized = files.filter((file) => fs.statSync(path.join(out, file)).size > 25 * 1024 * 1024);
if (oversized.length) throw new Error(`Cloudflare Pages accepts files up to 25 MiB: ${oversized.join(", ")}`);
