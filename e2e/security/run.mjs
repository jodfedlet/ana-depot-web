/**
 * SECURITY suite — LOCAL STACK (real Spring Boot API, local Supabase). Most of it talks to the API DIRECTLY, bypassing the frontend: the static application is
 * public files, so nothing it hides is protected unless the server refuses. The browser part checks that tampering with browser state grants nothing.
 * Same environment and safety guard as the storefront suites (e2e/storefront/lib.mjs), plus E2E_SUPABASE_SECRET_KEY (server side only: creates two test
 * customers) and API_DIR (the API sources, from which the list of administration endpoints is read, so that a new endpoint cannot be forgotten).
 * Usage: npm run e2e:security
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { admin, bodyText, check, env, key, launch, newPage, publicApi, results, section, settle, sleep, uniqPhone } from "../storefront/lib.mjs";

if (!env.SK) { console.error("Set E2E_SUPABASE_SECRET_KEY (server side only: it creates the test customers)."); process.exit(2); }
const API_DIR = process.env.API_DIR ?? path.resolve(import.meta.dirname, "../../../ana-depot-api");
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script`, false, String(e.message).split("\n")[0]); } };
const call = (method, url, { token, headers = {}, body } = {}) => fetch(`${env.API}${url}`, { method, headers: { Accept: "application/json", ...(body !== undefined ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers }, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
const json = async (r) => { try { return await r.json(); } catch { return null; } };

function adminEndpoints() {
  const found = [];
  const walk = (dir) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) { const p = path.join(dir, e.name); if (e.isDirectory()) walk(p); else if (e.name.endsWith("Controller.java")) read(p); } };
  const read = (file) => {
    const source = fs.readFileSync(file, "utf8");
    const base = source.match(/@RequestMapping\(\s*(?:path\s*=\s*|value\s*=\s*)?"([^"]*)"/)?.[1] ?? "";
    for (const m of source.matchAll(/@(Get|Post|Put|Patch|Delete)Mapping(?:\(([^)]*)\))?/g)) {
      const url = base + (m[2]?.match(/"([^"]*)"/)?.[1] ?? "");
      if (url.startsWith("/api/v1/admin/")) found.push({ method: m[1].toUpperCase(), url: url.replace(/\{[^}]*method[^}]*\}/i, "MONCASH").replace(/\{[^}]+\}/g, "00000000-0000-4000-8000-000000000000") });
    }
  };
  walk(path.join(API_DIR, "src/main/java"));
  return found;
}

const password = "Str0ng-pass-1";
async function customer(tag) {
  const email = `sec-${tag}-${Date.now()}@example.test`;
  const made = await fetch(`${env.SB}/auth/v1/admin/users`, { method: "POST", headers: { apikey: env.SK, Authorization: `Bearer ${env.SK}`, "Content-Type": "application/json" }, body: JSON.stringify({ email, password, email_confirm: true }) });
  if (!made.ok) throw new Error(`cannot create a test customer: ${made.status}`);
  return { email, ...(await signIn(email)) };
}
async function signIn(email) {
  const r = await fetch(`${env.SB}/auth/v1/token?grant_type=password`, { method: "POST", headers: { apikey: env.KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
  const s = await r.json();
  if (!s.access_token) throw new Error(`sign-in failed: ${r.status}`);
  return { token: s.access_token, refresh: s.refresh_token };
}
const part = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const decode = (t) => t.split(".").slice(0, 2).map((x) => JSON.parse(Buffer.from(x, "base64url").toString()));

const A = await customer("a");
const B = await customer("b");
for (const c of [A, B]) await call("GET", "/api/v1/me", { token: c.token });
const endpoints = adminEndpoints();

/** The same request to every administration endpoint; returns the ones whose status is not in `allowed`. A small body so that writes reach authorization. */
async function sweep(token, allowed, headers) {
  const wrong = [];
  for (const e of endpoints) {
    const r = await call(e.method, e.url, { token, headers: { ...(e.method === "GET" ? {} : { "Idempotency-Key": crypto.randomUUID() }), ...headers }, body: ["POST", "PUT", "PATCH"].includes(e.method) ? {} : undefined });
    if (!allowed.includes(r.status)) wrong.push(`${e.method} ${e.url.replace(/0{8}-0000-4000-8000-0{12}/g, "{id}")} -> ${r.status}`);
  }
  return wrong;
}

await run("staff authorization", async () => {
  section("1. Every administration endpoint, directly");
  check("the list of administration endpoints was read from the API sources", endpoints.length >= 70, endpoints.length);
  let wrong = await sweep(undefined, [401]);
  check(`anonymous: all ${endpoints.length} administration endpoints answer 401`, wrong.length === 0, wrong.slice(0, 4).join(" | "));
  wrong = await sweep(A.token, [403]);
  check(`a signed-in customer: all ${endpoints.length} answer 403`, wrong.length === 0, wrong.slice(0, 4).join(" | "));
  const staff = await admin("GET", "/admin/products?size=1");
  check("control: the staff token of this stack is accepted (the sweep is not refusing everybody)", staff.status === 200, staff.status);
});

await run("jwt", async () => {
  section("2. Token validation by the API");
  const [header, claims] = decode(A.token);
  const [h, p, s] = A.token.split(".");
  const forged = {
    "claims edited to add an administrator role, original signature": `${h}.${part({ ...claims, app_metadata: { ...claims.app_metadata, roles: ["admin"] } })}.${s}`,
    "alg=none, no signature": `${part({ alg: "none", typ: "JWT" })}.${part({ ...claims, app_metadata: { roles: ["admin"] } })}.`,
    "HS256 signed with the publishable key (algorithm confusion)": (() => { const body = `${part({ ...header, alg: "HS256" })}.${part({ ...claims, app_metadata: { roles: ["admin"] } })}`; return `${body}.${crypto.createHmac("sha256", env.KEY).update(body).digest("base64url")}`; })(),
    "signed by another ES256 key with the same key id": (() => { const { privateKey } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" }); const body = `${h}.${part({ ...claims, app_metadata: { roles: ["admin"] } })}`; return `${body}.${crypto.sign("sha256", Buffer.from(body), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`; })(),
    "expiry pushed into the future, original signature": `${h}.${part({ ...claims, exp: claims.exp + 86400 })}.${s}`,
    "signature removed": `${h}.${p}.`,
    "not a token": "not-a-token",
    "the refresh token used as access token": A.refresh,
    "the publishable key used as access token": env.KEY,
  };
  for (const [name, token] of Object.entries(forged)) {
    const [me, adminRead] = [await call("GET", "/api/v1/me", { token }), await call("GET", "/api/v1/admin/products", { token })];
    check(`refused: ${name}`, me.status === 401 && adminRead.status === 401, `${me.status} ${adminRead.status}`);
  }
});

await run("user metadata", async () => {
  section("3. User-editable metadata grants nothing");
  const c = await customer("meta");
  const edit = await fetch(`${env.SB}/auth/v1/user`, { method: "PUT", headers: { apikey: env.KEY, Authorization: `Bearer ${c.token}`, "Content-Type": "application/json" }, body: JSON.stringify({ data: { roles: ["admin"], role: "OWNER", staff: true }, app_metadata: { roles: ["admin"] } }) });
  const fresh = await signIn(c.email);
  const [, claims] = decode(fresh.token);
  check("a customer cannot write app_metadata roles through their own session", !(claims.app_metadata?.roles ?? []).includes("admin"), `${edit.status} ${JSON.stringify(claims.app_metadata)}`);
  const me = await json(await call("GET", "/api/v1/me", { token: fresh.token }));
  check("user_metadata claiming to be an owner does not make the API see staff", me?.staff === false && (await call("GET", "/api/v1/admin/products", { token: fresh.token })).status === 403, JSON.stringify({ staff: me?.staff, role: me?.role }));
});

await run("isolation", async () => {
  section("4. Customer data isolation");
  const product = await publicApi("/products/tapis-de-sol");
  const phone = uniqPhone();
  const unaccepted = await call("POST", "/api/v1/reservations", { headers: key(), body: { lines: [{ productId: product.id, variantId: null, quantity: 1, currency: "HTG" }], contact: { firstName: "Sans", lastName: "Conditions", dialCode: "+509", phone: uniqPhone() }, locale: "fr", acknowledgedTerms: false } });
  const refusal = await json(unaccepted);
  check("the server refuses an order that does not accept the published terms", unaccepted.status === 422 && (refusal?.errors ?? refusal?.fieldErrors ?? []).some((e) => e.field === "acknowledgedTerms" && e.code === "terms_not_acknowledged"), `${unaccepted.status} ${refusal?.code}`);
  const made = await call("POST", "/api/v1/reservations", { token: A.token, headers: key(), body: { lines: [{ productId: product.id, variantId: null, quantity: 1, currency: "HTG" }], contact: { firstName: "Alice", lastName: "Securite", dialCode: "+509", phone }, locale: "fr", acknowledgedTerms: true } });
  const reservation = await json(made);
  check("customer A places an order", made.status === 201, `${made.status} ${reservation?.code ?? ""}`);
  const listA = await json(await call("GET", "/api/v1/me/reservations", { token: A.token }));
  const id = listA?.items?.[0]?.id;
  check("A sees it in their own account", !!id && listA.items.some((r) => r.reference === reservation?.reference));
  const own = await call("GET", `/api/v1/me/reservations/${id}`, { token: A.token });
  const other = await call("GET", `/api/v1/me/reservations/${id}`, { token: B.token });
  check("B cannot open A's order by id (404), A can", own.status === 200 && other.status === 404, `${own.status} ${other.status}`);
  const listB = await json(await call("GET", "/api/v1/me/reservations", { token: B.token }));
  check("B's list does not contain it", Array.isArray(listB?.items) && !listB.items.some((r) => r.reference === reservation.reference));
  check("anonymous requests to /me are refused", (await Promise.all(["/api/v1/me", "/api/v1/me/profile", "/api/v1/me/reservations", `/api/v1/me/reservations/${id}`].map((u) => call("GET", u)))).every((r) => r.status === 401));
  const wrong = await call("POST", "/api/v1/reservations/lookup", { token: B.token, body: { reference: reservation.reference, phone: "30000000" } });
  const unknown = await call("POST", "/api/v1/reservations/lookup", { body: { reference: "ANA-ZZZZZZZZ", phone: "30000000" } });
  const [w, u] = [await json(wrong), await json(unknown)];
  check("lookup with A's reference and a wrong phone is indistinguishable from an unknown reference", wrong.status === unknown.status && wrong.status === 404 && w?.code === u?.code, `${wrong.status} ${unknown.status} ${w?.code} ${u?.code}`);
  const cancel = await call("POST", "/api/v1/reservations/cancel", { token: B.token, headers: key(), body: { reference: reservation.reference, phone: "30000000", reason: "x" } });
  const still = await json(await call("GET", `/api/v1/me/reservations/${id}`, { token: A.token }));
  check("B cannot cancel A's order", cancel.status >= 400 && cancel.status < 500 && still?.status === "PENDING_REVIEW", `${cancel.status} ${still?.status}`);
  await call("PUT", "/api/v1/me/profile", { token: B.token, body: { firstName: "Bob", lastName: "Securite", phone: uniqPhone(), preferredLocale: "fr", userId: decode(A.token)[1].sub, staff: true, roles: ["admin"] } });
  const [profileA, meB] = [await json(await call("GET", "/api/v1/me/profile", { token: A.token })), await json(await call("GET", "/api/v1/me", { token: B.token }))];
  check("extra fields in a profile update neither reach another account nor grant anything", profileA?.firstName !== "Bob" && meB?.staff === false);
});

await run("cors", async () => {
  section("5. Cross-origin access");
  const origin = new URL(env.WEB).origin;
  const preflight = (from, target = "/api/v1/admin/products") => fetch(`${env.API}${target}`, { method: "OPTIONS", headers: { Origin: from, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization,x-correlation-id" } });
  const ok = await preflight(origin);
  check("the configured storefront origin is allowed, without credentials", ok.status === 200 && ok.headers.get("access-control-allow-origin") === origin && ok.headers.get("access-control-allow-credentials") !== "true", `${ok.status} ${ok.headers.get("access-control-allow-origin")}`);
  for (const from of ["https://evil.example", `${origin}.evil.example`, "null", origin.replace("http:", "https:")]) {
    const [pre, get] = [await preflight(from), await fetch(`${env.API}/api/v1/categories`, { headers: { Origin: from } })];
    check(`origin ${from} gets no cross-origin access`, !pre.headers.get("access-control-allow-origin") && !get.headers.get("access-control-allow-origin"), `${pre.status} ${get.status} ${get.headers.get("access-control-allow-origin")}`);
  }
  const h = (await call("GET", "/api/v1/me", { token: A.token })).headers;
  check("private answers are never cacheable", /no-store/.test(h.get("cache-control") ?? ""), h.get("cache-control"));
});

const browser = await launch();
const login = async (email) => {
  const { ctx, page } = await newPage(browser, { serviceWorkers: "block" });
  await page.goto(`${env.WEB}/fr/auth/login`); await settle(page);
  await page.getByLabel("E-mail").fill(email); await page.getByLabel("Mot de passe", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  await page.waitForURL(/\/account/, { timeout: 20000 });
  await settle(page);
  return { ctx, page };
};
const authCookies = async (ctx) => (await ctx.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name));

await run("browser tampering", async () => {
  section("6. Tampering with browser state");
  const { ctx, page } = await login(A.email);
  await page.evaluate(() => { for (const k of ["ana.admin", "ana.session", "ana.me", "staff", "role"]) { localStorage.setItem(k, JSON.stringify({ staff: true, role: "OWNER" })); sessionStorage.setItem(k, "OWNER"); } document.cookie = "staff=true; path=/"; });
  await page.goto(`${env.WEB}/fr/admin/dashboard`); await settle(page, 1500);
  let t = await bodyText(page);
  check("local/session storage and cookies claiming staff open nothing", /Accès refusé|pas autorisé|n'a pas accès/i.test(t) && !/Tableau de bord/.test(t), t.slice(0, 80));
  // the strongest browser-side lie: the application is TOLD it is staff
  const adminAnswers = [];
  page.on("response", (r) => { if (r.url().includes("/api/v1/admin/") && r.request().method() === "GET") adminAnswers.push(r.status()); });
  await page.route("**/api/v1/me", async (route) => { if (route.request().method() !== "GET") return route.continue(); const real = await route.fetch(); const body = await real.json(); await route.fulfill({ response: real, json: { ...body, staff: true, role: "OWNER", permissions: [], capabilities: ["ADMINISTRATION"] } }); });
  await page.goto(`${env.WEB}/fr/admin/customers`); await settle(page, 2000);
  t = await bodyText(page);
  const real = (await admin("GET", "/admin/customers?size=50")).body.items.map((c) => c.phone).filter(Boolean);
  check("a forged /me answer can at most draw the empty shell: every administration request is refused (401/403) and no customer data appears", adminAnswers.every((s) => s === 401 || s === 403) && !real.some((phone) => t.includes(phone)), `${adminAnswers.join(",")}`);
  await ctx.close();
});

await run("session lifecycle", async () => {
  section("7. Restore, logout, revocation, expiry handling");
  let { ctx, page } = await login(B.email);
  await page.reload(); await settle(page);
  check("the session is restored after a full reload", /\/fr\/account/.test(page.url()), page.url());
  await page.goto(`${env.WEB}/fr/account/profile`); await settle(page);
  await page.getByRole("button", { name: /Se déconnecter|Déconnexion/ }).first().click();
  await page.waitForURL(/status=signed_out/, { timeout: 15000 }).catch(() => {});
  check("logout ends on the signed-out screen", /status=signed_out/.test(page.url()), page.url());
  check("logout removes the session cookies", (await authCookies(ctx)).length === 0, (await authCookies(ctx)).map((c) => c.name).join(","));
  await page.goBack(); await sleep(2500);
  const t = await bodyText(page);
  check("Back after logout shows no account data", !t.includes(B.email) || /auth\/login/.test(page.url()), page.url());
  await page.goto(`${env.WEB}/fr/account`); await page.waitForURL(/auth\/login/, { timeout: 15000 }).catch(() => {});
  check("the protected page sends a signed-out visitor to sign in", /auth\/login\?next=%2Faccount/.test(page.url()), page.url());
  await ctx.close();

  ({ ctx, page } = await login(B.email));
  const mine = await authCookies(ctx);
  const stored = JSON.parse(Buffer.from(mine.sort((a, b) => a.name.localeCompare(b.name)).map((c) => c.value).join("").replace(/^base64-/, ""), "base64url").toString());
  await fetch(`${env.SB}/auth/v1/logout?scope=global`, { method: "POST", headers: { apikey: env.KEY, Authorization: `Bearer ${stored.access_token}` } });
  await page.goto(`${env.WEB}/fr/account`); await page.waitForURL(/auth\/login/, { timeout: 20000 }).catch(() => {});
  check("a session revoked elsewhere is not honoured by the application on the next load", /auth\/login/.test(page.url()), page.url());
  const after = await call("GET", "/api/v1/me", { token: stored.access_token });
  // JWTs are verified by signature and expiry: revocation reaches the API when the token expires. Recorded, not asserted either way.
  console.log(`INFO  the API answers ${after.status} to the revoked session's still-unexpired access token (stateless JWT validation; its lifetime is the Supabase JWT expiry)`);
  await ctx.close();

  ({ ctx, page } = await login(A.email));
  const parts = (await authCookies(ctx));
  await ctx.addCookies(parts.map((c) => ({ ...c, value: `base64-${part({ access_token: "expired.or.garbage", refresh_token: "gone", expires_at: 1, expires_in: 0, token_type: "bearer", user: { id: "x" } })}` })).slice(0, 1));
  await page.goto(`${env.WEB}/fr/account`); await page.waitForURL(/auth\/login/, { timeout: 20000 }).catch(() => {});
  check("an expired access token that cannot be refreshed leads to sign-in, not to account data", /auth\/login/.test(page.url()), page.url());
  await ctx.close();
});

await browser.close();
const failed = results.filter((r) => !r.ok).length;
console.log(`\nSECURITY: ${results.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
