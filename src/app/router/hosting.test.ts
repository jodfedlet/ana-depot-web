import { describe, expect, it } from "vitest";
import { cloudflareRedirects, fileFor, hostingManifest, matchesPattern, planHosting } from "../../../vite/hosting";
import { headerRules } from "../../lib/security/headers";
import { routes } from "./routes";
import { appRoutePatterns } from "./shell-paths";

const patterns = appRoutePatterns(routes);
const plan = planHosting(patterns, ["terms", "privacy"]);

/** Every address of the incident's requirement list that this application has under that name or as an alias. */
const CANONICAL = ["/", "/products", "/categories", "/cart", "/checkout", "/account", "/account/orders", "/auth/login", "/auth/callback", "/admin", "/admin/dashboard",
  "/admin/products", "/admin/orders", "/admin/reservations", "/admin/customers", "/admin/inventory", "/admin/settings"];

describe("hosting plan, derived from the route table (regression: /admin answered 404 on the host)", () => {
  it("gives every address without a parameter its own file, so a plain file host serves it with no rules", () => {
    for (const path of CANONICAL) expect(plan.exact, path).toContain(path);
    for (const path of patterns.filter((p) => !p.includes(":"))) expect(plan.exact, path).toContain(path);
    expect(fileFor("/")).toBe("index.html");
    expect(fileFor("/admin/dashboard")).toBe("admin/dashboard.html");
  });
  it("keeps the former locale-prefixed addresses reachable so the app can redirect them", () => {
    for (const path of ["/ht", "/ht/admin", "/fr/products", "/en/auth/login"]) expect(plan.exact, path).toContain(path);
    expect(plan.dynamic).toContain("/fr/admin/products/:id");
  });
  it("rewrites only parameter addresses; there is no catch-all", () => {
    expect(plan.dynamic.length).toBeGreaterThan(0);
    for (const p of plan.dynamic) expect(p).toMatch(/:\w+/);
    for (const unknown of ["/nope", "/admin/nope", "/products/a/b", "/fr/nope", "/api/v1/me"]) {
      expect(plan.exact, unknown).not.toContain(unknown);
      expect(plan.dynamic.filter((p) => matchesPattern(p, unknown)), unknown).toEqual([]);
    }
  });
  it("lists the information pages as files, so an unknown one stays a 404", () => {
    expect(plan.exact).toContain("/info/terms");
    expect(plan.dynamic).not.toContain("/info/:slug");
  });
  it("does not let a Cloudflare rule shadow a real file", () => {
    const text = cloudflareRedirects(plan, plan.exact);
    expect(text.indexOf("/admin/products/new /admin/products/new 200")).toBeGreaterThan(-1);
    expect(text.indexOf("/admin/products/new /admin/products/new 200")).toBeLessThan(text.indexOf("/admin/products/:id /app-shell 200"));
    expect(text).not.toContain("/* ");
  });
  it("gives a host configured by API the same rewrites and the security headers", () => {
    const manifest = hostingManifest(plan, headerRules({ SECURITY_HTTPS_ONLY: "true" }));
    expect(manifest.rewrites).toContainEqual({ source: "/admin/products/:id", destination: "/app-shell.html" });
    expect(manifest.rewrites.map((r) => r.source)).toEqual(plan.dynamic);
    const names = manifest.headers.filter((h) => h.path === "/*").map((h) => h.name);
    expect(names).toEqual(expect.arrayContaining(["Content-Security-Policy", "X-Content-Type-Options", "X-Frame-Options", "Strict-Transport-Security"]));
    expect(manifest.headers.some((h) => h.path === "/embed/*" && h.name === "Content-Security-Policy")).toBe(false);
  });
});
