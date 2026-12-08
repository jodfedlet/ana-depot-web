import { createMemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { BARE_APP_SEGMENTS, LEGACY_AUTH_PATHS, preferredLocale, withLocale } from "./locale";
import { routes } from "./routes";

describe("preferredLocale (cookie, then browser languages, then fr)", () => {
  it("uses the saved choice first", () => {
    expect(preferredLocale("a=1; ana_locale=ht; b=2", ["fr-FR"])).toBe("ht");
  });
  it("then the browser's languages, in order", () => {
    expect(preferredLocale("", ["ht-HT", "fr"])).toBe("ht");
    expect(preferredLocale("", ["en-US", "fr-FR"])).toBe("fr");
  });
  it("ignores an invalid saved value and falls back to French", () => {
    expect(preferredLocale("ana_locale=xx", [])).toBe("fr");
    expect(preferredLocale("", [])).toBe("fr");
  });
});

describe("withLocale", () => {
  it("prefixes the path and keeps the query and the fragment", () => {
    expect(withLocale("fr", "/")).toBe("/fr");
    expect(withLocale("ht", "/products/x", "?page=2", "#top")).toBe("/ht/products/x?page=2#top");
  });
  it("maps the old auth URLs and keeps their parameters", () => {
    expect(withLocale("fr", "/login")).toBe("/fr/auth/login");
    expect(withLocale("fr", "/admin/sign-in")).toBe("/fr/auth/login?next=%2Fadmin");
    expect(withLocale("ht", "/reset-password/", "?code=abc")).toBe("/ht/auth/update-password?code=abc");
  });
  it("every legacy path is also served by the static host (so the app can redirect it)", () => {
    for (const legacy of Object.keys(LEGACY_AUTH_PATHS)) expect(BARE_APP_SEGMENTS).toContain(legacy.split("/")[1]);
  });
});

/** The real route table in a memory data router: loaders and redirects run exactly as in the browser (no rendering needed). */
async function land(path: string): Promise<string> {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  for (let i = 0; i < 200 && router.state.navigation.state !== "idle" || !router.state.initialized; i++) await new Promise((r) => setTimeout(r, 5));
  const { pathname, search, hash } = router.state.location;
  router.dispose();
  return `${pathname}${search}${hash}`;
}

describe("route table: redirects and deep links", () => {
  it.each([
    ["/", "/fr"],
    ["/products", "/fr/products"],
    ["/products/tee-shirt?ref=x", "/fr/products/tee-shirt?ref=x"],
    ["/login", "/fr/auth/login"],
    ["/admin/sign-in", "/fr/auth/login?next=%2Fadmin"],
    ["/fr/admin/payment-methods", "/fr/admin/payment-methods"],
  ])("%s lands on %s", async (from, to) => {
    expect(await land(from)).toBe(to);
  });
  it.each(["/fr", "/ht/products", "/fr/products/a-slug", "/fr/categories/c", "/fr/reservations/ANA-K7M2QX", "/ht/info/terms", "/fr/auth/callback", "/fr/account/profile", "/fr/embed/catalog"])(
    "deep link %s stays where it is",
    async (path) => expect(await land(path)).toBe(path),
  );
});

describe("appRoutePatterns (the static host's rewrite rules come from the route table)", async () => {
  const { appRoutePatterns } = await import("./shell-paths");
  const patterns = appRoutePatterns(routes);
  it("lists every page of the app under a language, with placeholders, and nothing else", () => {
    for (const p of ["", "products", "products/:slug", "categories/:slug", "cart", "reserve/confirmation/:reference", "reservations/:reference", "info/:slug",
      "account", "account/profile", "auth/login", "auth/callback", "embed/catalog", "admin", "admin/dashboard", "admin/products/new", "admin/products/:id",
      "admin/customers/:key", "admin/payment-methods", "payment/return"]) expect(patterns, p).toContain(p);
    expect(patterns).not.toContain("*");
    expect(patterns).not.toContain("missing");
    expect(patterns).not.toContain("embed");
    // No administration registration or login page exists (the legacy `sign-in`/`register` paths ARE routes: redirects to the one sign-in page).
    expect(patterns.filter((p) => /^admin\/(login|sign-up|signup|register|invite|setup|bootstrap)$/.test(p))).toEqual([]);
    expect(patterns).toContain("admin/sign-in");
  });
  it("puts exact paths before placeholder paths", () => {
    const firstDynamic = patterns.findIndex((p) => p.includes(":"));
    expect(patterns.slice(firstDynamic).every((p) => p.includes(":"))).toBe(true);
  });
});
