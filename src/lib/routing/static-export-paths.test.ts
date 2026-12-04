import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { DYNAMIC_ROUTE_SHELLS, LEGACY_AUTH_PATHS } from "./static-export-paths";

const app = path.resolve(import.meta.dirname, "../../app/[locale]");

/** Every page file whose route has a parameter after the language, as { route without groups, page source }. */
function dynamicPages(dir = app, segments: string[] = []): { route: string; source: string }[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return dynamicPages(path.join(dir, entry.name), entry.name.startsWith("(") ? segments : [...segments, entry.name]);
    return entry.name === "page.tsx" && segments.some((s) => s.startsWith("[")) ? [{ route: segments.join("/"), source: readFileSync(path.join(dir, entry.name), "utf8") }] : [];
  });
}

describe("static export: every run-time route parameter has a shell the Pages rewrites point at", () => {
  // info pages are a closed list generated at build time: each one is a real file
  const pages = dynamicPages().filter((p) => p.route !== "info/[slug]");

  it("lists exactly the dynamic pages of the application", () => {
    expect(pages.map((p) => p.route.replace(/\/\[[^\]]+\]$/, "")).sort()).toEqual(DYNAMIC_ROUTE_SHELLS.map((r) => r.route).sort());
  });

  it("uses the placeholder each page generates", () => {
    for (const { route, placeholder } of DYNAMIC_ROUTE_SHELLS) {
      const page = pages.find((p) => p.route.startsWith(`${route}/[`));
      expect(page?.source, route).toContain(`: "${placeholder}" }`);
    }
  });

  it("only takes the parameter from the last segment, which is what `useRouteParam` reads", () => {
    for (const { route } of pages) expect(route.split("/").filter((s) => s.startsWith("["))).toEqual([route.split("/").at(-1)]);
  });

  it("keeps the old sign-in URLs pointing at the current ones", () => {
    expect(LEGACY_AUTH_PATHS["/admin/sign-in"]).toBe("/auth/login?next=%2Fadmin");
    expect(LEGACY_AUTH_PATHS["/reset-password"]).toBe("/auth/update-password");
    for (const target of Object.values(LEGACY_AUTH_PATHS)) expect(target).toMatch(/^\/auth\//);
  });
});
