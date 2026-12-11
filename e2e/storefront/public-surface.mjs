/**
 * PUBLIC SURFACE suite (Chromium) — reads the public storefront and the public API of a dedicated local stack; NO identity and NO data is written. Run with E2E_PUBLIC_ONLY=1
 * (`npm run e2e:public`): the shared library then needs only the named, local web and API targets.
 * Covers: every public page in French and Haitian Creole (no raw translation keys, one <h1>, no horizontal overflow at 390 px, no broken internal links), legal and policy
 * content, language and currency persistence, security headers, what the public API never exposes, hostile input (XSS and SQL injection inputs asserted to be INERT, not merely sent),
 * tracking protection (identical answers, brute-force limit, spoofed forwarding headers), keyboard and form accessibility, error recovery when the API is unreachable, empty states.
 */
import { bodyText, check, env, inLanguage, launch, newPage, overflow, pageErrors, results, section, settle, shot, until } from "./lib.mjs";

const browser = await launch();
const run = async (name, fn) => { try { await fn(); } catch (e) { check(`${name}: script`, false, `${String(e.message).split("\n")[0]} @ ${(String(e.stack).match(/public-surface\.mjs:(\d+)/) ?? [])[1] ?? "?"}`); } };
const norm = (t) => t.replace(/[  ]/g, " ");
const api = (path, init) => fetch(`${env.API}/api/v1${path}`, init);
const json = async (res) => { try { return await res.json(); } catch { return null; } };
const failedRequests = [];
const apiOrigin = new URL(env.API).origin;

const INFO = ["how-it-works", "pickup", "contact", "terms", "privacy", "returns", "reservation-policy", "cookies"];
const PAGES = ["", "/products", "/search", "/cart", "/reserve", "/reservations", "/auth/login", "/auth/sign-up", "/auth/forgot-password", ...INFO.map((s) => `/info/${s}`)];
/** A whole visible line that is a translation key (dotted lower-camel segments), not prose. */
const keyLines = (text) => text.split("\n").map((l) => l.trim()).filter((l) => /^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+){2,}$/.test(l));

await run("pages", async () => {
  section("1. Every public page in French and Haitian Creole (390 px and 1280 px)");
  for (const [locale, lang] of [["fr", "fr"], ["ht", "ht"]]) {
    for (const width of [1280, 390]) {
      const { ctx, page } = await newPage(browser, { width });
      page.on("requestfailed", (r) => { if (/\/api\/v1\//.test(r.url()) || r.url().startsWith(env.WEB)) failedRequests.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`); });
      for (const path of PAGES) {
        const res = await page.goto(inLanguage(path, locale), { waitUntil: "domcontentloaded" });
        await settle(page, 200);
        const text = norm(await page.locator("body").innerText());
        const label = `${locale}${path || "/"} @${width}`;
        const h1 = await page.locator("h1").count();
        const bad = keyLines(text);
        const ok = res !== null && res.status() < 400 && h1 === 1 && bad.length === 0 && (await overflow(page)) <= 1 && (await page.locator("html").getAttribute("lang")) === lang;
        check(`${label}: loads, one <h1>, lang="${lang}", no raw translation key, no horizontal overflow`, ok, `status ${res?.status()} h1=${h1} keys=${bad.join(",")} overflow=${await overflow(page)}`);
      }
      await ctx.close();
    }
  }
  check("no [i18n] missing-key warning and no uncaught browser error on any page", pageErrors.length === 0, pageErrors.slice(0, 3).join(" | "));
  check("no failed critical network request while browsing the public pages", failedRequests.length === 0, failedRequests.slice(0, 3).join(" | "));
});

await run("browser-api-origin", async () => {
  section("1b. Public business requests go directly to the configured API");
  const { ctx, page } = await newPage(browser);
  const calls = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith("/api/v1/")) {
      calls.push({ request, method: request.method(), url: url.href, origin: url.origin, path: url.pathname, status: null, correlationId: null, responseCorrelationId: null });
    }
  });
  page.on("response", (response) => {
    const call = calls.find((candidate) => candidate.request === response.request());
    if (!call) return;
    call.status = response.status();
    call.responseCorrelationId = response.headers()["x-correlation-id"] ?? null;
  });

  const categoriesResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.origin === apiOrigin && url.pathname === "/api/v1/categories" && response.request().method() === "GET";
  }, { timeout: 10000 }).catch(() => null);
  await page.goto(`${env.WEB}/products`, { waitUntil: "domcontentloaded" });
  await categoriesResponse;
  await settle(page, 500);

  const categories = calls.find((call) => call.method === "GET" && call.path === "/api/v1/categories");
  const businessCalls = calls.filter((call) => call.method !== "OPTIONS");
  check("the browser sends public API traffic to the configured API origin, never the same-origin proxy", businessCalls.length > 0 && businessCalls.every((call) => call.origin === apiOrigin), [...new Set(businessCalls.map((call) => call.origin))].join(", "));
  check("GET /api/v1/categories has the exact configured backend Request URL", !!categories && categories.url === `${env.API.replace(/\/$/, "")}/api/v1/categories`, categories?.url);
  check("the categories request returns 200 and its response exposes the matching correlation id", !!categories && categories.status === 200 && /^[A-Za-z0-9_-]{8,64}$/.test(categories.request.headers()["x-correlation-id"] ?? "") && categories.responseCorrelationId === categories.request.headers()["x-correlation-id"], `${categories?.status} ${categories?.responseCorrelationId ?? ""}`);
  console.log(`INFO  /products: ${businessCalls.length} browser API calls (${new Set(businessCalls.map((call) => `${call.method} ${call.path}`)).size} distinct operations)`);
  await ctx.close();
});

await run("links", async () => {
  section("2. No broken internal link (header, footer, home, info pages)");
  const { ctx, page } = await newPage(browser);
  const hrefs = new Set();
  for (const path of ["", "/info/how-it-works", "/info/terms", "/products"]) {
    await page.goto(`${env.WEB}${path || "/"}`, { waitUntil: "domcontentloaded" });
    await settle(page, 200);
    for (const h of await page.locator("a[href^='/']").evaluateAll((as) => as.map((a) => a.getAttribute("href")))) hrefs.add(h.split("#")[0].split("?")[0]);
  }
  const bad = [];
  for (const h of hrefs) {
    if (!h || /^\/(_next|api)\//.test(h)) continue;
    const r = await page.request.get(`${env.WEB}${h}`, { maxRedirects: 5 });
    if (r.status() >= 400) bad.push(`${h} -> ${r.status()}`);
  }
  check(`all ${hrefs.size} internal links answer (no 4xx/5xx)`, bad.length === 0, bad.join(" | "));
  await ctx.close();
});

await run("policies", async () => {
  section("3. Legal and policy pages: complete, truthful, in both languages");
  const { ctx, page } = await newPage(browser);
  // Changed expectation (online store, owner 2026-12-10): the terms no longer say payment happens only at pickup or that the store never delivers. They say the customer
  // chooses an offered method, an order is paid only once the payment is confirmed, a mobile-money receipt confirms nothing, and delivery is limited to published zones.
  const facts = { fr: { text48: /48 heures/, choice: /moyens de paiement proposés au moment de commander/, confirmed: /n'est payée que lorsque le paiement est confirmé/, receipt: /envoyer le reçu ne confirme pas le paiement/ },
    ht: { text48: /48 èdtan/, choice: /mwayen peman yo ofri lè w ap kòmande/, confirmed: /peye sèlman lè peman an konfime/, receipt: /voye resi a pa konfime peman an/ } };
  for (const locale of ["fr", "ht"]) {
    for (const slug of ["terms", "privacy", "returns", "reservation-policy", "cookies", "pickup"]) {
      await page.goto(inLanguage(`/info/${slug}`, locale), { waitUntil: "domcontentloaded" });
      await page.locator("main h1").waitFor(); // the app renders after the document: reading earlier reads an empty shell
      const t = norm(await page.locator("body").innerText());
      check(`${locale}/${slug}: real content, not a placeholder`, t.length > 600 && !/coming soon|à rédiger|à compléter|a ranpli|lorem ipsum|TODO|\[.*à définir.*\]/i.test(t), `${t.length} chars`);
      check(`${locale}/${slug}: no delivery claim, no invented street address, no payment method that does not exist`, !/nous livrons(?! uniquement)|livraison à domicile|nou livre(?! sèlman)|\d{2,} (rue|avenue|rit).{0,40}(Port-au-Prince|Pétion|Delmas)/i.test(t) && !/Stripe/.test(t));
    }
    await page.goto(inLanguage("/info/terms", locale), { waitUntil: "domcontentloaded" });
    const t = norm(await page.locator("body").innerText());
    check(`${locale}/terms: the 48-hour pending expiry is stated`, facts[locale].text48.test(t));
    check(`${locale}/terms: the customer chooses among offered methods, and only a confirmed payment counts`, facts[locale].choice.test(t) && facts[locale].confirmed.test(t));
    check(`${locale}/terms: a mobile-money receipt is not presented as a payment`, facts[locale].receipt.test(t) && !/(accepte|aksepte)[^.]{0,40}MonCash/i.test(t));
  }
  const fr = norm(await (async () => { await page.goto(inLanguage("/info/privacy", "fr")); return page.locator("body").innerText(); })());
  const ht = norm(await (async () => { await page.goto(inLanguage("/info/privacy", "ht")); return page.locator("body").innerText(); })());
  check("the Haitian Creole privacy page is a real translation (not the French text)", ht !== fr && ht.length > 600);
  await page.goto(inLanguage("/info/terms", "fr"));
  await page.getByRole("button", { name: /^Kreyòl/ }).first().click();
  check("switching language keeps the same page and the same address", await page.waitForFunction(() => document.documentElement.lang === "ht", null, { timeout: 8000 }).then(() => new URL(page.url()).pathname === "/info/terms").catch(() => false), page.url());
  await ctx.close();
});

await run("currency", async () => {
  section("4. HTG / USD selector: persistent and accessible");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
  const group = page.getByRole("group").filter({ has: page.getByRole("button", { name: "USD" }) }).first();
  check("the currency selector is a labelled group with HTG and USD buttons", (await group.count()) > 0 && (await group.getByRole("button", { name: "HTG" }).count()) === 1 && !!(await group.getAttribute("aria-label")));
  await group.getByRole("button", { name: "USD" }).click();
  check("USD is marked pressed (aria-pressed)", await until(async () => (await group.getByRole("button", { name: "USD" }).getAttribute("aria-pressed")) === "true"));
  await page.goto(`${env.WEB}/products`, { waitUntil: "networkidle" });
  await page.reload({ waitUntil: "networkidle" });
  const again = page.getByRole("group").filter({ has: page.getByRole("button", { name: "USD" }) }).first();
  check("USD stays selected after navigation and reload", await until(async () => (await again.getByRole("button", { name: "USD" }).getAttribute("aria-pressed")) === "true"));
  await again.getByRole("button", { name: "HTG" }).click();
  await page.reload({ waitUntil: "networkidle" });
  check("switching back to HTG persists too", await until(async () => (await page.getByRole("group").filter({ has: page.getByRole("button", { name: "HTG" }) }).first().getByRole("button", { name: "HTG" }).getAttribute("aria-pressed")) === "true"));
  await ctx.close();
});

await run("headers", async () => {
  section("5. Browser protections: security headers of the web app and of the API");
  const web = await fetch(`${env.WEB}/`);
  const csp = web.headers.get("content-security-policy") ?? "";
  check("the web app sends a Content-Security-Policy with frame-ancestors 'none', object-src 'none', base-uri 'self' and no unsafe-eval", /frame-ancestors 'none'/.test(csp) && /object-src 'none'/.test(csp) && /base-uri 'self'/.test(csp) && !/unsafe-eval/.test(csp), csp.slice(0, 160));
  check("MIME sniffing and framing are refused (nosniff, X-Frame-Options)", web.headers.get("x-content-type-options") === "nosniff" && /deny/i.test(web.headers.get("x-frame-options") ?? ""));
  check("a strict referrer policy is sent", /strict-origin|no-referrer|same-origin/.test(web.headers.get("referrer-policy") ?? ""));
  for (const p of ["/admin", "/account", "/auth/login"]) {
    const r = await fetch(`${env.WEB}${p}`, { redirect: "manual" });
    check(`${p} is never cached (private, no-store)`, /no-store/.test(r.headers.get("cache-control") ?? ""), r.headers.get("cache-control") ?? "none");
  }
  const a = await api("/products?size=1");
  check("API responses are not cacheable and not sniffable", /no-store/.test(a.headers.get("cache-control") ?? "") && a.headers.get("x-content-type-options") === "nosniff");
  check("API: a locked-down CSP and no framing", /default-src 'none'/.test(a.headers.get("content-security-policy") ?? "") && /deny/i.test(a.headers.get("x-frame-options") ?? ""));
  const foreign = await api("/products?size=1", { headers: { Origin: "https://evil.example" } });
  check("CORS: a foreign origin gets no Access-Control-Allow-Origin", !foreign.headers.get("access-control-allow-origin"));
  const own = await api("/products?size=1", { headers: { Origin: env.WEB } });
  check("CORS: the storefront's own origin is allowed, without credentials", own.headers.get("access-control-allow-origin") === env.WEB && !own.headers.get("access-control-allow-credentials"));
  const pre = await api("/reservations", { method: "OPTIONS", headers: { Origin: "https://evil.example", "Access-Control-Request-Method": "POST" } });
  check("CORS preflight from a foreign origin is refused", !pre.headers.get("access-control-allow-origin") && pre.status >= 400, String(pre.status));
});

await run("api-exposure", async () => {
  section("6. What the public API never exposes, and how it refuses what it should");
  const forbidden = /"(availableQuantity|onHand|reserved|stock|stockQuantity|costPrice|internalNote|staffNotes?|email|phone|dialCode|userId|auth_user_id|password|secret|token)"\s*:/i;
  const urls = ["/products?size=50", "/categories", "/store/pickup", "/store/payment-options"];
  const list = await json(await api("/products?size=1"));
  const first = list?.items?.[0];
  if (first) urls.push(`/products/${first.slug ?? first.id}`);
  for (const u of urls) {
    const body = await (await api(u)).text();
    check(`GET ${u.split("?")[0]}${u.includes("/products/") ? "/{slug}" : ""}: no stock count, cost, contact data or secret in the response`, !forbidden.test(body), (body.match(forbidden) ?? [""])[0]);
  }
  const states = new Set();
  for (const p of (await json(await api("/products?size=50")))?.items ?? []) states.add(p.availability);
  check("every public availability is one of the four states (never a number)", [...states].every((s) => ["IN_STOCK", "LOW_STOCK", "OUT_OF_STOCK", "UNTRACKED_AVAILABLE"].includes(s)), [...states].join(","));
  for (const [what, res] of [["admin reservations", await api("/admin/reservations")], ["admin staff", await api("/admin/staff")], ["me", await api("/me")], ["customer reservations", await api("/me/reservations")]]) {
    check(`anonymous ${what}: 401`, res.status === 401, String(res.status));
  }
  for (const p of ["/actuator/env", "/actuator/heapdump", "/actuator/beans", "/actuator/prometheus", "/v3/api-docs", "/swagger-ui.html"]) {
    const r = await fetch(`${env.API}${p}`);
    check(`${p} is not reachable anonymously`, r.status === 401 || r.status === 404, String(r.status));
  }
  const cookieOnly = await api("/admin/products", { method: "POST", headers: { "Content-Type": "application/json", Cookie: "sb-access-token=anything; session=anything" }, body: "{}" });
  check("CSRF: a state-changing admin call that carries only cookies (no bearer token) is refused", cookieOnly.status === 401, String(cookieOnly.status));
  const bad = await api("/reservations", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() }, body: '{"lines": [' });
  const badBody = await bad.text();
  check("malformed JSON gives a 400 problem answer with no stack trace or framework detail", bad.status === 400 && !/\bat [a-z]+\.[a-z.]+\(|Exception|org\.springframework|com\.anadepot/.test(badBody), `${bad.status} ${badBody.slice(0, 80)}`);
  const noKey = await api("/reservations", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  check("a reservation without an Idempotency-Key is refused (never creates a duplicate-prone record)", noKey.status === 422 || noKey.status === 400, String(noKey.status));
});

await run("hostile-input", async () => {
  section("7. Hostile input is inert: XSS and SQL injection inputs are asserted to be harmless");
  const total = (await json(await api("/products?size=1")))?.totalItems ?? 0;
  const sqli = ["' OR '1'='1", "'; DROP TABLE products; --", "\" OR 1=1 --", "1; SELECT pg_sleep(5)", "%00", "\\", "a".repeat(3000), "${7*7}", "{{7*7}}"];
  const statuses = [];
  for (const q of sqli) {
    const t0 = Date.now();
    const r = await api(`/products?q=${encodeURIComponent(q)}&size=50`);
    const body = await json(r);
    statuses.push(r.status);
    check(`search "${q.slice(0, 24)}": answered safely (no 5xx), no extra rows, no delay`, r.status < 500 && (r.status !== 200 || (body?.totalItems ?? 0) <= total) && Date.now() - t0 < 4000, `status ${r.status} total ${body?.totalItems} ${Date.now() - t0}ms`);
  }
  check("the products table is intact after the injection attempts", ((await json(await api("/products?size=1")))?.totalItems ?? 0) === total);

  const { ctx, page } = await newPage(browser);
  let dialogs = 0;
  page.on("dialog", async (d) => { dialogs++; await d.dismiss(); });
  const payloads = ["<img src=x onerror=window.__xss=1>", "\"><script>window.__xss=1</script>", "<svg onload=window.__xss=1>", "javascript:window.__xss=1"];
  for (const p of payloads) {
    for (const url of [`/search?q=${encodeURIComponent(p)}`, `/products?q=${encodeURIComponent(p)}`, `/products/${encodeURIComponent(p)}`]) {
      await page.goto(`${env.WEB}${url}`, { waitUntil: "domcontentloaded" });
      await settle(page, 300);
      const executed = await page.evaluate(() => window.__xss === 1);
      // injected = a real element or event-handler attribute created from the payload. (Inline scripts that merely CONTAIN the text as escaped JSON data are how Next.js ships the
      // page state, and are inert.)
      const injected = await page.evaluate(() => !!document.querySelector("img[src='x'], svg[onload]") || [...document.querySelectorAll("*")].some((el) => [...el.attributes].some((a) => /^on/i.test(a.name))));   // an event-handler attribute (the search box legitimately echoes the query as an escaped value)
      const raw = await (await page.request.get(`${env.WEB}${url}`)).text();
      const unescaped = /<img src=x|<svg onload|<script>window\.__xss/.test(raw);
      check(`${url.slice(0, 52)}: the payload did not execute, no element or handler was injected, and the raw HTML contains it only escaped`, !executed && !injected && !unescaped && dialogs === 0, `executed=${executed} injected=${injected} unescaped=${unescaped} dialogs=${dialogs}`);
    }
  }
  await page.goto(`${env.WEB}/reservations`);
  await page.getByLabel("Référence").fill("<script>window.__xss=1</script>");
  await page.getByLabel("Téléphone").fill("<img src=x onerror=window.__xss=1>");
  await page.getByRole("button", { name: "Afficher ma commande" }).click();
  await settle(page, 600);
  check("the tracking form treats script input as data: inert, generic answer, nothing executed", !(await page.evaluate(() => window.__xss === 1)) && dialogs === 0 && !/Exception|stack/i.test(await bodyText(page)));
  await shot(page, "public-hostile-input");
  await ctx.close();
});

await run("tracking", async () => {
  section("8. Reservation tracking: generic answers, brute-force limit, spoofed forwarding headers");
  const look = (reference, phone, headers = {}) => api("/reservations/lookup", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify({ reference, phone }) });
  const a = await look("ANA-ZZZZZZ", "37000001");
  const b = await look("not-a-reference", "37000001");
  const c = await look("ANA-ZZZZZZ", "");
  const [ja, jb] = [await json(a), await json(b)];
  const strip = (j) => JSON.stringify({ ...j, correlationId: undefined, instance: undefined });
  check("an unknown reference and a malformed reference get the SAME 404 (no way to tell which exist)", a.status === 404 && b.status === 404 && strip(ja) === strip(jb), `${a.status} ${b.status}`);
  check("a missing phone is a field validation error, not a hint about the reference", c.status === 400 || c.status === 422, String(c.status));
  // per-reference brute force: the answer changes to 429 after a bounded number of tries, whoever asks
  let blockedAt = 0;
  for (let i = 1; i <= 60 && !blockedAt; i++) if ((await look("ANA-BRUTEF", String(37000000 + i))).status === 429) blockedAt = i;
  check("guessing the phone of ONE reference is stopped by a limit (429)", blockedAt > 0 && blockedAt <= 40, `429 at try ${blockedAt}`);
  const after = await look("ANA-BRUTEF", "37000999", { "X-Forwarded-For": "203.0.113.77" });
  check("the stop does not depend on a forwarded address the caller chose", after.status === 429);
  // per-client limit with a different SPOOFED forwarding address on every call: the header must not buy extra attempts
  let ipBlockedAt = 0;
  for (let i = 1; i <= 260 && !ipBlockedAt; i++) {
    const r = await look(`ANA-SPF${String(i).padStart(4, "0").replace(/0/g, "K").replace(/1/g, "M")}`.slice(0, 11), "37000000", { "X-Forwarded-For": `198.51.100.${i % 250}, 10.0.0.${i % 250}`, "X-Real-IP": `192.0.2.${i % 250}` });
    if (r.status === 429) ipBlockedAt = i;
  }
  check("rotating spoofed X-Forwarded-For / X-Real-IP values does NOT bypass the per-client limit (real 429)", ipBlockedAt > 0, `429 at call ${ipBlockedAt}`);
  const limited = await look("ANA-ZZZZZZ", "37000001");
  const problem = await json(limited);
  check("the 429 carries Retry-After and a stable problem code (no internals)", limited.status === 429 && !!limited.headers.get("retry-after") && problem?.code === "rate_limited");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/reservations`);
  await page.getByLabel("Référence").fill("ANA-ZZZZZZ");
  await page.getByLabel("Téléphone").fill("37000001");
  await page.getByRole("button", { name: "Afficher ma commande" }).click();
  check("the browser shows the limit as a translated 'too many requests' message, not a code", await until(async () => /Trop de demandes/.test(await bodyText(page)) && !/rate_limited/.test(await bodyText(page))));
  await ctx.close();
});

await run("keyboard", async () => {
  section("9. Keyboard, labels, focus and status announcements");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
  const reachable = [];
  for (let i = 0; i < 14; i++) { await page.keyboard.press("Tab"); reachable.push(await page.evaluate(() => (document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent || document.activeElement?.getAttribute("placeholder") || "").trim().slice(0, 40))); }
  check("the first Tab reaches the 'skip to content' link", /Aller au contenu/.test(reachable[0] ?? ""), reachable[0]);
  check("search, language (Français / Kreyòl), account and cart are reachable with the keyboard alone, in a sensible order", [/Rechercher/i, /Français/, /Kreyòl/, /connecter|Compte/i, /Panier/].every((re) => reachable.some((t) => re.test(t))) && reachable.findIndex((t) => /Rechercher/i.test(t)) < reachable.findIndex((t) => /Panier/.test(t)), reachable.join(" | "));
  await page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  const focusStyle = await page.evaluate(() => { const s = getComputedStyle(document.activeElement); return { outline: s.outlineStyle, width: s.outlineWidth, shadow: s.boxShadow }; });
  check("focus is visible on the skip link (an outline or ring)", focusStyle.outline !== "none" || focusStyle.shadow !== "none", JSON.stringify(focusStyle));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  check("activating the skip link jumps past the header: the next Tab lands inside the main content", await until(async () => page.evaluate(() => !!document.activeElement?.closest("main"))));
  await page.goto(`${env.WEB}/auth/login`, { waitUntil: "networkidle" });
  const unlabeled = await page.evaluate(() => [...document.querySelectorAll("input:not([type=hidden])")].filter((i) => !(i.labels && i.labels.length) && !i.getAttribute("aria-label") && !i.getAttribute("aria-labelledby")).map((i) => i.name || i.type));
  check("every form field on the sign-in page has an accessible label", unlabeled.length === 0, unlabeled.join(","));
  await page.getByRole("button", { name: "Se connecter", exact: true }).click();
  check("submitting the empty sign-in form is announced (alert or invalid fields), not silent", await until(async () => (await page.locator("[role=alert], [aria-invalid=true], :invalid").count()) > 0));
  await page.goto(`${env.WEB}/reservations`, { waitUntil: "networkidle" });
  await page.getByRole("button", { name: "Afficher ma commande" }).click();
  check("tracking form: missing fields give an error linked to the field (aria-describedby) and focus moves to it", await until(async () => page.evaluate(() => { const a = document.activeElement; return !!a && a.tagName === "INPUT" && (a.getAttribute("aria-invalid") === "true" || !!a.getAttribute("aria-describedby")); })));
  const m = await newPage(browser, { width: 390 });
  await m.page.goto(`${env.WEB}/`, { waitUntil: "networkidle" });
  await m.page.getByRole("button", { name: /menu/i }).click();
  check("the phone menu is a dialog and Escape closes it, returning focus", await until(async () => (await m.page.getByRole("dialog").count()) > 0) && (await m.page.keyboard.press("Escape"), await until(async () => (await m.page.getByRole("dialog").count()) === 0)));
  await m.ctx.close();
  await ctx.close();
});

await run("recovery", async () => {
  section("10. Empty states and recovery when the API is temporarily unavailable");
  const { ctx, page } = await newPage(browser);
  await page.goto(`${env.WEB}/cart`, { waitUntil: "networkidle" });
  check("the empty cart says so and offers a way forward", /panier est vide/i.test(await bodyText(page)) && (await page.getByRole("link", { name: /Parcourir|produits/i }).count()) > 0);
  await page.goto(`${env.WEB}/search?q=zzzz-aucun-produit-9`, { waitUntil: "networkidle" });
  await settle(page, 600);
  check("a search with no result shows an explicit empty state, not a blank page", /Aucun|aucun résultat|Pas de résultat/i.test(await bodyText(page)));
  // Changed expectation (F1, owner decision of this phase: keep the static SPA, no SSR): a product slug is only known to the API, so the static host serves the
  // app shell with HTTP 200 (docs/seo.md "Unknown product URLs"). The old "HTTP 404" assertion is replaced by what a crawler and a visitor must get instead.
  const missing = await page.goto(`${env.WEB}/products/does-not-exist-xyz`, { waitUntil: "networkidle" });
  const missingHead = await page.evaluate(() => ({
    robots: document.querySelector('meta[name="robots"]')?.getAttribute("content") ?? "",
    canonical: document.querySelectorAll('link[rel="canonical"]').length,
    jsonLd: document.querySelectorAll('script[type="application/ld+json"]').length,
    ogType: document.querySelector('meta[property="og:type"]')?.getAttribute("content") ?? "",
  }));
  check("a missing product shows the localized not-found view with a way back", /introuvable|n'existe pas|trouvé/i.test(await bodyText(page)) && (await page.getByRole("link", { name: /Parcourir|produits/i }).count()) > 0);
  check("a missing product is noindex with no canonical, no JSON-LD and no product Open Graph", /noindex/.test(missingHead.robots) && missingHead.canonical === 0 && missingHead.jsonLd === 0 && missingHead.ogType !== "product", JSON.stringify({ status: missing?.status(), ...missingHead }));
  check("a missing product is not in the sitemap", !(await (await fetch(`${env.WEB}/sitemap.xml`)).text()).includes("does-not-exist-xyz"));
  const unknown = await page.goto(`${env.WEB}/no-such-page-xyz`);
  check("an unknown page is a 404 without a stack trace", unknown?.status() === 404 && !/at .*\(.*:\d+:\d+\)|Error:/.test(await bodyText(page)));

  // the API becomes unreachable while the storefront is open: the page must say so in plain words, and recover by itself when it returns
  const { ctx: ctx2, page: p2 } = await newPage(browser, { serviceWorkers: "block" });
  const abortApi = (route) => route.abort("connectionrefused");
  await p2.route(`${env.API}/**`, abortApi);
  await p2.goto(`${env.WEB}/search?q=lampe`, { waitUntil: "domcontentloaded" });
  check("with the API unreachable the search page says so in plain words and offers a retry (no blank page, no raw error)", !!(await until(async () => /Impossible de charger|Connexion impossible/i.test(await bodyText(p2)) && (await p2.getByRole("button", { name: /Réessayer/i }).count()) > 0, { timeout: 15000 })) && !/NetworkError|Failed to fetch|ECONN|undefined|TypeError/.test(await bodyText(p2)));
  await shot(p2, "public-api-down");
  await p2.unroute(`${env.API}/**`, abortApi);
  await p2.locator("main").getByRole("button", { name: /Réessayer/i }).first().click();   // ONE click must be enough: an outage fails the categories and the results together
  check("when the API is back, ONE click on retry recovers the page (no manual reload, no second error)", !!(await until(async () => !/Impossible de charger|Connexion impossible/i.test(await bodyText(p2)), { timeout: 15000 })));
  await ctx2.close();
  await ctx.close();
});

console.log(`\n${results.filter((r) => r.ok).length} passed, ${results.filter((r) => !r.ok).length} failed`);
console.log(pageErrors.length ? `page errors:\n${pageErrors.slice(0, 10).join("\n")}` : "no unexpected page errors");
await browser.close();
process.exit(results.some((r) => !r.ok) ? 1 : 0);
