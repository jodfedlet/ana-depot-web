#!/usr/bin/env node
/**
 * Serves a BUILT site (dist/) the way a Render static site does, so the production artifact can be verified on a developer machine:
 *   - a file answers its own address; `/x` and `/x/` are answered by `x.html` (or `x/index.html`);
 *   - rewrite rules and response headers apply only when given (.hosting/manifest.json, as scripts/render-configure.mjs would send them), and a rule never
 *     overrides an existing file;
 *   - anything else is `404.html` with status 404;
 *   - `_redirects` and `_headers` are ordinary files to such a host (Render does not read them).
 * Without `--rules` it behaves like a Render service whose dashboard has no rules at all — the situation that caused the /admin 404 incident.
 *
 *   node scripts/serve-static.mjs [--port 3100] [--dir dist] [--rules .hosting/manifest.json]
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml",
  ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8", ".xml": "application/xml",
  ".webmanifest": "application/manifest+json", ".woff2": "font/woff2",
};

const escape = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
/** `*` matches any string from that position; `:name` matches one path segment. */
export const pattern = (source) => new RegExp(`^${source.split("/").map((s) => (s.startsWith(":") ? "[^/]+" : s.split("*").map(escape).join(".*"))).join("/")}$`);

export function resolveFile(root, pathname) {
  const clean = path.posix.normalize(pathname);
  const bare = clean.length > 1 ? clean.replace(/\/+$/, "") : "";
  const candidates = bare ? [bare, `${bare}.html`, `${bare}/index.html`] : ["/index.html"];
  for (const c of candidates) {
    const file = path.join(root, c);
    if (file.startsWith(root + path.sep) && fs.existsSync(file) && fs.statSync(file).isFile()) return file;
  }
  return null;
}

export function createStaticServer({ dir = "dist", manifest = null } = {}) {
  const root = path.resolve(dir);
  const rewrites = (manifest?.rewrites ?? []).map((r) => ({ test: pattern(r.source), destination: r.destination }));
  const headers = (manifest?.headers ?? []).map((h) => ({ test: pattern(h.path), name: h.name, value: h.value }));

  return http.createServer((req, res) => {
    if (req.method !== "GET" && req.method !== "HEAD") { res.writeHead(405, { Allow: "GET, HEAD" }); res.end(); return; }
    let pathname;
    try { pathname = decodeURIComponent(new URL(req.url, "http://static.invalid").pathname); } catch { res.writeHead(400); res.end(); return; }
    let status = 200;
    let file = resolveFile(root, pathname);
    if (!file) {
      const rule = rewrites.find((r) => r.test.test(pathname));
      file = rule ? resolveFile(root, rule.destination) : null;
    }
    if (!file) { status = 404; file = resolveFile(root, "/404.html"); }
    for (const h of headers) if (h.test.test(pathname)) res.setHeader(h.name, h.value);
    res.setHeader("Content-Type", file ? TYPES[path.extname(file)] ?? "application/octet-stream" : "text/plain");
    const body = file ? fs.readFileSync(file) : Buffer.from("Not Found");
    res.writeHead(status, { "Content-Length": body.length });
    res.end(req.method === "HEAD" ? undefined : body);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const opt = (name, fallback) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : fallback; };
  const rules = opt("rules", null);
  const manifest = rules ? JSON.parse(fs.readFileSync(path.resolve(web, rules), "utf8")) : null;
  const port = Number(opt("port", "3100"));
  createStaticServer({ dir: path.resolve(web, opt("dir", "dist")), manifest }).listen(port, "127.0.0.1", () =>
    console.log(`static site on http://127.0.0.1:${port} (${manifest ? `${manifest.rewrites.length} rewrites, ${manifest.headers.length} headers` : "no host rules"})`));
}
