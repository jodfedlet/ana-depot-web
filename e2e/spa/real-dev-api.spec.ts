import fs from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { API_ORIGIN, recordRequests } from "./support";

/**
 * NO STUBS. The local static build talks to the REAL development API and the REAL Supabase project, exactly as the deployed site would.
 *
 * The browser must present the deployed origin (https://dev.anadepot.com) because the API's CORS allows that origin only (a 127.0.0.1 origin is refused: 403).
 * So Chromium resolves dev.anadepot.com to this machine, where the SAME static build is served over HTTPS by the production static host:
 *   VITE_API_BASE_URL=<dev API> VITE_SUPABASE_URL=<dev project> VITE_SITE_URL=https://dev.anadepot.com npm run build
 *   npx wrangler dev --config wrangler.dev.jsonc --local-protocol https --port 443 --ip 127.0.0.1
 *   E2E_REAL_DEV=1 npx playwright test --project=real-dev-api
 * Nothing is proxied: requests to the API origin leave the browser for the API host itself. Read-only: public GETs and Supabase's public settings only.
 * Evidence (network log + screenshots) is written to docs/migration/evidence/.
 */
test.skip(!process.env.E2E_REAL_DEV, "set E2E_REAL_DEV=1 (and serve the build as described above) to run against the real development API");
test.use({
  baseURL: "https://dev.anadepot.com",
  ignoreHTTPSErrors: true, // the local static host's self-signed certificate (the name is the deployed one; the bytes are this build)
  launchOptions: { args: ["--host-resolver-rules=MAP dev.anadepot.com 127.0.0.1"] },
});

const evidence = path.resolve("docs/migration/evidence");

test("the catalog loads from the real API, directly, with CORS granted to the site origin", async ({ page }) => {
  fs.mkdirSync(evidence, { recursive: true });
  const rec = recordRequests(page);
  const answers: { method: string; url: string; status: number; allowOrigin: string | null; correlationId: string | null; ms: number }[] = [];
  const started = new Map<string, number>();
  page.on("request", (r) => started.set(r.url() + r.method(), Date.now()));
  page.on("response", async (res) => {
    const url = new URL(res.url());
    if (url.origin === API_ORIGIN || url.hostname.endsWith(".supabase.co")) {
      const h = await res.allHeaders();
      answers.push({ method: res.request().method(), url: `${url.origin}${url.pathname}`, status: res.status(), allowOrigin: h["access-control-allow-origin"] ?? null, correlationId: h["x-correlation-id"] ?? null, ms: Date.now() - (started.get(res.url() + res.request().method()) ?? Date.now()) });
    }
  });
  const failures: string[] = [];
  page.on("requestfailed", (r) => failures.push(`${r.method()} ${r.url()} ${r.failure()?.errorText}`));
  page.on("console", (m) => { if (m.type() === "error") failures.push(`console: ${m.text()}`); });

  await page.goto("/fr/products");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Tous les produits/);
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(evidence, "real-dev-products-fr.png"), fullPage: true });
  await page.goto("/ht");
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(evidence, "real-dev-home-ht.png"), fullPage: true });
  await page.goto("/fr/auth/login");
  await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.screenshot({ path: path.join(evidence, "real-dev-login-fr.png"), fullPage: true });
  rec.stop();

  const api = answers.filter((a) => a.url.startsWith(API_ORIGIN));
  fs.writeFileSync(path.join(evidence, "real-dev-network.json"), `${JSON.stringify({
    site: "https://dev.anadepot.com (local static build, wrangler static assets, HTTPS)",
    apiOrigin: API_ORIGIN,
    requestsToSiteApiPath: rec.requests.filter((r) => r.url.hostname === "dev.anadepot.com" && r.url.pathname.startsWith("/api/")).map((r) => r.url.pathname),
    apiAndAuthResponses: answers,
    failures,
  }, null, 2)}\n`);

  expect(api.length, "the pages called the API").toBeGreaterThan(0);
  expect(api.map((a) => new URL(a.url).pathname)).toContain("/api/v1/categories");
  for (const a of api.filter((x) => x.method !== "OPTIONS")) {
    expect(a.status, a.url).toBeLessThan(500);
    expect(a.allowOrigin, `${a.url} CORS`).toBe("https://dev.anadepot.com");
  }
  expect(rec.requests.filter((r) => r.url.hostname === "dev.anadepot.com" && r.url.pathname.startsWith("/api/"))).toEqual([]);
  expect(failures.filter((f) => /CORS|ERR_FAILED|net::/i.test(f))).toEqual([]);
});

test("the previously failing URL is gone: dev.anadepot.com/api/v1/categories is a plain 404 (no proxy), the API answers on its own origin", async ({ page, request }) => {
  const site = await page.goto("/api/v1/categories");
  expect(site?.status()).toBe(404);
  const direct = await request.get(`${API_ORIGIN}/api/v1/categories`, { headers: { Origin: "https://dev.anadepot.com" } });
  expect(direct.status()).toBe(200);
  expect(direct.headers()["access-control-allow-origin"]).toBe("https://dev.anadepot.com");
  expect(Array.isArray(await direct.json())).toBe(true);
});
