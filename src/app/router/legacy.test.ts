import { describe, expect, it } from "vitest";
import { loginPath, authCallbackUrl } from "@/lib/auth/paths";
import { LEGACY_AUTH_PATHS, PATH_ALIASES, legacyAuthTarget, legacyLocaleTarget } from "./legacy";

describe("former locale-prefixed addresses", () => {
  it("keep their path, query and hash, and name the language to keep", () => {
    expect(legacyLocaleTarget("/ht/admin")).toEqual({ to: "/admin", locale: "ht" });
    expect(legacyLocaleTarget("/fr/admin/products", "?page=2&q=a%20b", "#x")).toEqual({ to: "/admin/products?page=2&q=a%20b#x", locale: "fr" });
    expect(legacyLocaleTarget("/en/products/")).toEqual({ to: "/products", locale: "en" });
    expect(legacyLocaleTarget("/fr")).toEqual({ to: "/", locale: "fr" });
  });
  it("go straight to the canonical sign-in page, never through a second redirect", () => {
    expect(legacyLocaleTarget("/ht/login")?.to).toBe("/auth/login");
    expect(legacyLocaleTarget("/fr/admin/sign-in")?.to).toBe("/auth/login?next=%2Fadmin");
  });
  it("cannot loop: no target starts with a language, even when prefixes were stacked", () => {
    for (const from of ["/fr/fr/admin", "/ht/en/fr", "/fr/ht/products"]) {
      const target = legacyLocaleTarget(from)!.to;
      expect(legacyLocaleTarget(target), from).toBeNull();
    }
  });
  it("cannot be turned into a redirect to another site", () => {
    for (const from of ["/fr//evil.example", "/fr/\\evil.example", "/fr///evil.example/x", "/fr/ht//evil.example"]) {
      const target = legacyLocaleTarget(from)!.to;
      expect(target, from).toMatch(/^\/(?![/\\])/);
      expect(new URL(target, "https://shop.example").origin).toBe("https://shop.example");
    }
  });
  it("leave canonical addresses alone, including words that only start like a language", () => {
    for (const path of ["/", "/admin", "/products", "/french", "/htm", "/english/x", "/info/fr"]) expect(legacyLocaleTarget(path), path).toBeNull();
  });
});

describe("other former addresses and aliases", () => {
  it("point at canonical pages only", () => {
    for (const target of [...Object.values(LEGACY_AUTH_PATHS), ...Object.values(PATH_ALIASES)]) expect(legacyLocaleTarget(target.split("?")[0]), target).toBeNull();
    for (const from of Object.keys(LEGACY_AUTH_PATHS)) expect(LEGACY_AUTH_PATHS[LEGACY_AUTH_PATHS[from].split("?")[0]], from).toBeUndefined();
  });
  it("merge the request's query with the target's, the request winning", () => {
    expect(legacyAuthTarget("/admin/sign-in")).toBe("/auth/login?next=%2Fadmin");
    expect(legacyAuthTarget("/admin/sign-in", "?next=%2Fadmin%2Forders")).toBe("/auth/login?next=%2Fadmin%2Forders");
    expect(legacyAuthTarget("/login", "?status=expired")).toBe("/auth/login?status=expired");
  });
});

describe("authentication addresses", () => {
  it("carry the requested page, with its query, and no language", () => {
    expect(loginPath("/admin/products?page=2")).toBe("/auth/login?next=%2Fadmin%2Fproducts%3Fpage%3D2");
    expect(loginPath("/account", "expired")).toBe("/auth/login?status=expired&next=%2Faccount");
    expect(authCallbackUrl("https://shop.example", "/admin/reports")).toBe("https://shop.example/auth/callback?next=%2Fadmin%2Freports");
  });
});
