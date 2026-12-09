#!/usr/bin/env node
/**
 * CONTRACT CHECK between the browser client and the Spring Boot API, entirely local (no broker, no hosted service). docs/testing/api.md, "Contract".
 *
 * Source of truth: the OpenAPI document generated from the REAL controllers by the API's OpenApiContractIntegrationTest
 * (../ana-depot-api/target/openapi/openapi.json; that test also proves the document and docs/api.md list the same endpoints).
 *
 *   1. calls    every request the client can send (src/**: `.get/.post/.put/.patch/.delete/.readBytes` with a literal path, found with the TypeScript
 *               compiler, the admin client's `/api/v1/admin` prefix applied) is an operation the API serves, with that method.
 *   2. fields   every property the client's response type declares (`get<ProductDto>(...)`, generics and nesting resolved by the type checker) exists in
 *               that operation's response schema; enum literal unions are a subset of the API's enum. A required (non-optional) property the API does not
 *               send is an ERROR; an optional one is a warning.
 *   3. live     (only when API_URL is set: the running local stack) the answers of the API's GET endpoints are validated against the document's schemas:
 *               no property the document does not declare, and every declared property has the declared type. Public reads anonymously; staff reads
 *               with the dedicated test staff identity when SUPABASE_URL, SUPABASE_PUBLIC_KEY, STAFF_EMAIL and STAFF_PASSWORD are set (otherwise reported
 *               as NOT RUN, never as passed). Limitation stated in the report: springdoc does not mark record fields required/nullable, so presence and
 *               null are not enforced by this pass (the API's integration tests assert them).
 *
 * Output: a Markdown + JSON report in CONTRACT_OUT (default artifacts/testing/contract) and exit 1 on any error.
 * Variables: OPENAPI_FILE (default ../ana-depot-api/target/openapi/openapi.json), API_URL, SUPABASE_URL, SUPABASE_PUBLIC_KEY, STAFF_EMAIL, STAFF_PASSWORD.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const SPEC_FILE = path.resolve(ROOT, process.env.OPENAPI_FILE ?? "../ana-depot-api/target/openapi/openapi.json");
const OUT = path.resolve(ROOT, process.env.CONTRACT_OUT ?? "artifacts/testing/contract");
const METHODS = new Set(["get", "post", "put", "patch", "delete", "readBytes"]);
const errors = [], warnings = [], notes = [];

if (!fs.existsSync(SPEC_FILE)) {
  console.error(`NOT RUN: no OpenAPI document at ${SPEC_FILE}. Generate it with the API's contract test:\n  (cd ../ana-depot-api && ./mvnw -Dtest=OpenApiContractIntegrationTest test)`);
  process.exit(2);
}
const spec = JSON.parse(fs.readFileSync(SPEC_FILE, "utf8"));
const norm = (p) => { const q = p.replace(/\?.*$/, "").replace(/\{[^}]+\}/g, "{}"); return q.length > 1 && q.endsWith("/") ? q.slice(0, -1) : q; };
const ops = new Map();
for (const [p, byMethod] of Object.entries(spec.paths ?? {})) for (const [m, op] of Object.entries(byMethod)) ops.set(`${m.toUpperCase()} ${norm(p)}`, { path: p, op });
const deref = (s, seen = new Set()) => {
  while (s?.$ref) { if (seen.has(s.$ref)) return s; seen.add(s.$ref); s = s.$ref.split("/").slice(1).reduce((o, k) => o?.[k], spec); }
  return s;
};
const responseSchema = (op) => {
  for (const code of ["200", "201", "202"]) { const c = op.responses?.[code]?.content; if (c) return Object.values(c)[0]?.schema ?? null; }
  return null;
};
const types = (s) => (Array.isArray(s?.type) ? s.type : s?.type ? [s.type] : []);

// ------------------------------------------------------------------------------------------------ 1 + 2: static, from the client's source
const cfg = ts.getParsedCommandLineOfConfigFile(path.join(ROOT, "tsconfig.app.json"), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, "\n")); } });
const program = ts.createProgram(cfg.fileNames, cfg.options);
const checker = program.getTypeChecker();
const calls = [];
for (const sf of program.getSourceFiles()) {
  const rel = path.relative(ROOT, sf.fileName);
  if (!rel.startsWith("src/") || /\.test\.tsx?$/.test(rel) || rel === "src/lib/api/admin/client.ts" || rel === "src/lib/api/http.ts") continue;
  const visit = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && METHODS.has(node.expression.name.text) && node.arguments.length) {
      const arg = node.arguments[0];
      let raw = null;
      if (ts.isStringLiteral(arg) || ts.isNoSubstitutionTemplateLiteral(arg)) raw = arg.text;
      // a substitution right after "/" is a path segment; anywhere else it builds the query string (for example `/settings/terms${query}`)
      else if (ts.isTemplateExpression(arg)) { raw = arg.head.text; for (const s of arg.templateSpans) raw += (raw.endsWith("/") ? "{}" : "?") + s.literal.text; }
      if (raw && raw.startsWith("/")) {
        const recv = node.expression.expression.getText(sf);
        const admin = rel.startsWith("src/lib/api/admin/") && /^(api|adminApi)$/.test(recv);
        const full = raw.startsWith("/api/") ? raw : admin ? `/api/v1/admin${raw}` : null;
        if (full) {
          const method = node.expression.name.text === "readBytes" ? "GET" : node.expression.name.text.toUpperCase();
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          calls.push({ method, path: norm(full), where: `${rel}:${line + 1}`, typeNode: node.typeArguments?.[0] ?? null });
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
}

const strip = (t) => (t.isUnion() ? t.types.filter((x) => !(x.flags & (ts.TypeFlags.Null | ts.TypeFlags.Undefined | ts.TypeFlags.Void))) : [t]);
function compare(tsType, schema, trail, where, depth = 0, seen = new Set()) {
  schema = deref(schema);
  if (!schema || depth > 8) return;
  const parts = strip(tsType);
  if (parts.length === 0) return;
  // enum: a union of string literals against an enum schema
  if (parts.every((p) => p.isStringLiteral())) {
    if (Array.isArray(schema.enum)) {
      const extra = parts.map((p) => p.value).filter((v) => !schema.enum.includes(v));
      if (extra.length) errors.push(`${where}  ${trail}: the client expects value(s) ${extra.join(", ")} the API never sends (API enum: ${schema.enum.join(", ")})`);
    }
    return;
  }
  if (parts.length > 1) return; // a wider union: not compared structurally
  const t = parts[0];
  if (checker.isArrayType(t)) {
    if (types(schema).includes("array")) compare(checker.getTypeArguments(t)[0], schema.items, `${trail}[]`, where, depth + 1, seen);
    else errors.push(`${where}  ${trail}: the client expects an array, the API declares ${types(schema).join("|") || "an undescribed value"}`);
    return;
  }
  if (!(t.flags & ts.TypeFlags.Object) || t.getCallSignatures().length) return;
  const props = checker.getPropertiesOfType(t);
  if (!props.length) return;
  if (!schema.properties) {
    if (schema.additionalProperties) return; // a map (for example localized text { fr, ht }): keys are data, not fields
    notes.push(`${where}  ${trail}: the API's schema does not describe this object, so its fields were not compared`);
    return;
  }
  const key = `${checker.typeToString(t)}@${JSON.stringify(schema).length}`;
  if (seen.has(key)) return;
  const next = new Set(seen).add(key);
  for (const p of props) {
    const optional = (p.flags & ts.SymbolFlags.Optional) !== 0;
    const sub = schema.properties[p.name];
    if (!sub) {
      (optional ? warnings : errors).push(`${where}  ${trail}.${p.name}: ${optional ? "optional field" : "field"} the client reads is not in the API's response schema`);
      continue;
    }
    const decl = p.valueDeclaration ?? p.declarations?.[0];
    if (decl) compare(checker.getTypeOfSymbolAtLocation(p, decl), sub, `${trail}.${p.name}`, where, depth + 1, next);
  }
}

const used = new Set();
for (const c of calls) {
  const key = `${c.method} ${c.path}`;
  const hit = ops.get(key);
  if (!hit) { errors.push(`${c.where}  ${key}: the client calls an operation the API does not serve`); continue; }
  used.add(key);
  if (c.typeNode) {
    const schema = responseSchema(hit.op);
    const tsType = checker.getTypeFromTypeNode(c.typeNode);
    if (!schema) { if (!(tsType.flags & (ts.TypeFlags.Void | ts.TypeFlags.Undefined | ts.TypeFlags.Unknown))) notes.push(`${c.where}  ${key}: typed ${checker.typeToString(tsType)} but the API declares no JSON body`); }
    else compare(tsType, schema, checker.typeToString(tsType), `${c.where}  ${key}`);
  }
}
const unusedByClient = [...ops.keys()].filter((k) => k.includes(" /api/v1/") && !used.has(k)).sort();

// ------------------------------------------------------------------------------------------------ 3: live answers of the running API
const live = { ran: false, checked: [], notRun: [] };
function validate(value, schema, at, out, depth = 0) {
  schema = deref(schema);
  if (!schema || depth > 12 || value === null) return;   // null: nullability is not declared by the generator (see header)
  const ty = types(schema);
  if (schema.allOf || schema.oneOf || schema.anyOf) return;
  if (ty.length === 0 && !schema.properties) return;
  const actual = Array.isArray(value) ? "array" : typeof value === "number" ? (Number.isInteger(value) ? "integer" : "number") : typeof value;
  const ok = ty.length === 0 || ty.includes(actual) || (actual === "integer" && ty.includes("number"));
  if (!ok) { out.push(`${at}: ${actual} where the document declares ${ty.join("|")}`); return; }
  if (Array.isArray(value)) { value.slice(0, 25).forEach((v, i) => validate(v, schema.items, `${at}[${i}]`, out, depth + 1)); return; }
  if (actual === "object") {
    if (schema.properties) {
      for (const [k, v] of Object.entries(value)) {
        if (!(k in schema.properties)) { if (!schema.additionalProperties) out.push(`${at}.${k}: sent by the API but not in the document`); continue; }
        validate(v, schema.properties[k], `${at}.${k}`, out, depth + 1);
      }
    } else if (schema.additionalProperties && typeof schema.additionalProperties === "object") for (const [k, v] of Object.entries(value)) validate(v, schema.additionalProperties, `${at}.${k}`, out, depth + 1);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) out.push(`${at}: ${JSON.stringify(value)} is not one of ${schema.enum.join(", ")}`);
}
async function liveCheck() {
  const API = process.env.API_URL?.replace(/\/+$/, "");
  if (!API) { live.notRun.push("API_URL is not set: no running API to compare with"); return; }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(API)) { live.notRun.push(`API_URL ${API} is not a loopback address: the live pass only reads the local test stack`); return; }
  live.ran = true;
  const getJson = async (p, token) => {
    const r = await fetch(API + p, { headers: { Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) } });
    return { status: r.status, body: r.headers.get("content-type")?.includes("json") ? await r.json() : null };
  };
  const one = async (template, concrete, token) => {
    const hit = ops.get(`GET ${norm(template)}`);
    if (!hit) { errors.push(`live  GET ${template}: not in the document`); return; }
    const r = await getJson(concrete, token);
    const out = [];
    if (r.status !== 200) out.push(`answered ${r.status}`);
    else validate(r.body, responseSchema(hit.op), "$", out);
    live.checked.push({ endpoint: `GET ${template}`, url: concrete, status: r.status, problems: out });
    for (const o of out) errors.push(`live  GET ${concrete}  ${o}`);
  };
  const cats = (await getJson("/api/v1/categories")).body ?? [];
  const page = (await getJson("/api/v1/products?size=5")).body;
  const prod = page?.items?.[0];
  await one("/api/v1/categories", "/api/v1/categories");
  if (cats[0]?.slug) await one("/api/v1/categories/{slug}", `/api/v1/categories/${encodeURIComponent(cats[0].slug)}`);
  await one("/api/v1/products", "/api/v1/products?size=5");
  if (prod?.slug) {
    await one("/api/v1/products/{idOrSlug}", `/api/v1/products/${encodeURIComponent(prod.slug)}`);
    const word = Object.values(prod.name ?? {}).find(Boolean)?.split(/\s+/)[0];
    if (word) await one("/api/v1/products/search", `/api/v1/products/search?q=${encodeURIComponent(word)}`);
  } else live.notRun.push("product detail/search: the local catalog has no published product");
  for (const p of ["/api/v1/store/pickup", "/api/v1/store/policies", "/api/v1/store/payment-options"]) await one(p, p);

  const { SUPABASE_URL: SB, SUPABASE_PUBLIC_KEY: KEY, STAFF_EMAIL: EMAIL, STAFF_PASSWORD: PW } = process.env;
  if (!(SB && KEY && EMAIL && PW)) { live.notRun.push("staff reads: SUPABASE_URL, SUPABASE_PUBLIC_KEY, STAFF_EMAIL and STAFF_PASSWORD are not all set"); return; }
  const tok = await fetch(`${SB.replace(/\/+$/, "")}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: EMAIL, password: PW }) }).then((r) => r.json()).catch(() => ({}));
  if (!tok.access_token) { live.notRun.push("staff reads: the staff test identity could not sign in"); return; }
  const t = tok.access_token;
  await getJson("/api/v1/me", t); // synchronizes the staff membership from the token, as the web app's first call does
  for (const p of ["/admin/reports/overview", "/admin/reports/stock", "/admin/reservations", "/admin/products", "/admin/categories", "/admin/inventory", "/admin/customers", "/admin/payments",
    "/admin/staff", "/admin/settings/pickup", "/admin/settings/terms", "/admin/settings/payment-methods", "/admin/alerts/count", "/admin/notifications/summary", "/admin/manual-payments"]) await one(`/api/v1${p}`, `/api/v1${p}`, t);
  const res = (await getJson("/api/v1/admin/reservations?size=1", t)).body?.items?.[0];
  if (res?.id) for (const p of ["", "/payments", "/ledger", "/reconciliation"]) await one(`/api/v1/admin/reservations/{id}${p}`, `/api/v1/admin/reservations/${res.id}${p}`, t);
  else live.notRun.push("reservation detail reads: the local stack has no reservation yet");
  const ap = (await getJson("/api/v1/admin/products?size=1", t)).body?.items?.[0];
  if (ap?.id) await one("/api/v1/admin/products/{id}", `/api/v1/admin/products/${ap.id}`, t);
}
await liveCheck().catch((e) => { errors.push(`live  the live pass failed: ${e.message}`); });

// ------------------------------------------------------------------------------------------------ report
fs.mkdirSync(OUT, { recursive: true });
const summary = {
  document: path.relative(ROOT, SPEC_FILE), operations: ops.size, clientCalls: calls.length, distinctOperationsUsed: used.size,
  errors, warnings, notes, live, servedButNotCalledByThisClient: unusedByClient,
  limitation: "springdoc marks no record field required or nullable: presence and null are asserted by the API's integration tests, not by this check",
};
fs.writeFileSync(path.join(OUT, "contract.json"), JSON.stringify(summary, null, 2));
const md = [
  "# Client ↔ API contract", "",
  `Document: \`${summary.document}\` (${ops.size} operations). Client: ${calls.length} calls to ${used.size} distinct operations.`, "",
  `**${errors.length === 0 ? "PASS" : "FAIL"}**: ${errors.length} error(s), ${warnings.length} warning(s). Live pass: ${live.ran ? `${live.checked.length} answers validated` : "NOT RUN"}${live.notRun.length ? ` (not run: ${live.notRun.join("; ")})` : ""}.`, "",
  ...(errors.length ? ["## Errors", "", ...errors.map((e) => `- ${e}`), ""] : []),
  ...(warnings.length ? ["## Warnings", "", ...warnings.map((e) => `- ${e}`), ""] : []),
  ...(notes.length ? ["## Not compared", "", ...notes.map((e) => `- ${e}`), ""] : []),
  "## Live answers", "", "| Endpoint | Status | Problems |", "|---|---|---|", ...live.checked.map((c) => `| \`${c.endpoint}\` | ${c.status} | ${c.problems.length ? c.problems.join("; ") : "none"} |`), "",
  `Limitation: ${summary.limitation}.`, "",
  "## Operations this client does not call", "", "(The administration and storefront are not the only callers: webhooks, uploads and team flows are used by other parties or other screens.)", "",
  ...unusedByClient.map((k) => `- \`${k}\``), "",
];
fs.writeFileSync(path.join(OUT, "contract.md"), md.join("\n"));
console.log(md.slice(0, 6).join("\n"));
for (const e of errors) console.log(`ERROR ${e}`);
for (const w of warnings) console.log(`WARN  ${w}`);
console.log(`report: ${path.relative(ROOT, path.join(OUT, "contract.md"))}`);
process.exit(errors.length ? 1 : 0);
