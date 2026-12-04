import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** Replaces the guarantees of the removed Worker build guard that still apply to the static export. */
const root = path.resolve(import.meta.dirname, "../..");
const code = (file: string) => readFileSync(path.join(root, file), "utf8").split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");

describe("static build guard", () => {
  it("keeps Cache Components and partial prefetching off", () => {
    expect(code("next.config.ts")).not.toMatch(/(cacheComponents|partialPrefetching)\s*:\s*true/);
  });
  it("builds the service worker at build time: there is no server to read src/pwa on request", () => {
    expect(code("src/app/sw.js/route.ts")).toContain('export const dynamic = "force-static"');
  });
});
