#!/usr/bin/env node
/**
 * Applies the build's hosting rules to a Render static site (Render ignores dist/_redirects and dist/_headers): the rewrite rules for the addresses that carry a
 * parameter and the security/cache headers, both generated from the route table and the build environment (.hosting/manifest.json).
 *
 *   npm run build                                   # with the SAME VITE_ and SECURITY_ values as the service
 *   node scripts/render-configure.mjs               # dry run: shows what would change, sends nothing unless RENDER_API_KEY is set (then only reads)
 *   node scripts/render-configure.mjs --apply       # saves the current rules to .hosting/, then REPLACES all route and header rules of the service
 *   node scripts/render-configure.mjs --restore .hosting/render-backup-<time>.json --apply
 *
 * Environment: RENDER_API_KEY (account settings > API keys), RENDER_SERVICE_ID (srv-…). Neither is ever written to a file or printed.
 * Render's PUT endpoints delete every rule that is not in the request: that is why a backup is written first.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const API = "https://api.render.com/v1";

export const routeRules = (manifest) => manifest.rewrites.map((r) => ({ type: "rewrite", source: r.source, destination: r.destination }));
export const headerRules = (manifest) => manifest.headers.map((h) => ({ path: h.path, name: h.name, value: h.value }));

async function call(key, method, url, body) {
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${key}`, Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`Render API ${method} ${url.slice(API.length).split("?")[0]} answered ${r.status}: ${(await r.text()).slice(0, 300)}`);
  return r.json();
}

/** Every current rule of one kind (the list endpoints are paged and wrap each item as { route | header, cursor }). */
async function list(key, service, kind, item) {
  const out = [];
  let cursor = "";
  for (;;) {
    const page = await call(key, "GET", `${API}/services/${service}/${kind}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`);
    out.push(...page.map((p) => p[item]));
    if (page.length < 100) return out;
    cursor = page.at(-1).cursor;
  }
}

async function main() {
  const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const restore = args.includes("--restore") ? args[args.indexOf("--restore") + 1] : null;
  const source = restore ?? ".hosting/manifest.json";
  const file = path.resolve(web, source);
  if (!fs.existsSync(file)) throw new Error(`${source} not found: run "npm run build" first`);
  const data = JSON.parse(fs.readFileSync(file, "utf8"));
  const routes = restore ? data.routes.map(({ type, source: from, destination }) => ({ type, source: from, destination })) : routeRules(data);
  const headers = restore ? headerRules({ headers: data.headers }) : headerRules(data);

  console.log(`${source}: ${routes.length} route rules, ${headers.length} header rules`);
  const { RENDER_API_KEY: key, RENDER_SERVICE_ID: service } = process.env;
  if (!key || !service) {
    for (const r of routes) console.log(`  ${r.type.padEnd(8)} ${r.source} -> ${r.destination}`);
    for (const h of headers) console.log(`  header   ${h.path}  ${h.name}: ${h.value}`);
    console.log("\nDry run: set RENDER_API_KEY and RENDER_SERVICE_ID to compare with the service; add --apply to change it.");
    if (apply) process.exitCode = 2;
    return;
  }
  if (!/^srv-[a-z0-9]+$/i.test(service)) throw new Error("RENDER_SERVICE_ID must look like srv-…");
  const current = { routes: await list(key, service, "routes", "route"), headers: await list(key, service, "headers", "header") };
  console.log(`the service now has ${current.routes.length} route rules and ${current.headers.length} header rules`);
  if (!apply) { console.log("Dry run: nothing was changed. Add --apply to replace the service's rules."); return; }

  fs.mkdirSync(path.join(web, ".hosting"), { recursive: true });
  const backup = path.join(".hosting", `render-backup-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
  fs.writeFileSync(path.join(web, backup), JSON.stringify(current, null, 2));
  console.log(`current rules saved to ${backup}`);
  await call(key, "PUT", `${API}/services/${service}/routes`, routes);
  await call(key, "PUT", `${API}/services/${service}/headers`, headers);
  console.log("applied. Verify with: node scripts/cf-smoke.mjs <site url> --api=<api origin>");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
