// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The language is never part of a URL. This scans everything that is shipped (application source, build scripts, public files, index.html) for an internal
 * address that starts with a language, written literally (`"/fr/..."`) or assembled (`` `/${locale}/...` ``). Dictionaries, tests and comments are not scanned;
 * the few files that exist to answer the FORMER addresses are listed with the reason.
 */
const ROOT = path.resolve(import.meta.dirname, "../..");
const ANSWERS_FORMER_ADDRESSES = ["src/app/router/routes.tsx", "src/app/router/legacy.ts", "src/lib/security/headers.ts", "vite/hosting.ts"];
const PREFIXED = [/["'`=]\/(?:fr|ht|en)(?=[/"'`?#])/, /["'`=]\/\$\{[^}]*(?:locale|lang|\bl\b)[^}]*\}/i];

const files = (dir: string): string[] =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]));

const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "$1").replace(/<!--[\s\S]*?-->/g, "");

export const offences = (text: string): string[] => code(text).split("\n").filter((line) => PREFIXED.some((re) => re.test(line)));

describe("no locale-prefixed internal links", () => {
  it("recognises a prefixed link and leaves translations and external addresses alone", () => {
    for (const bad of ['href="/fr/admin"', "to={`/${locale}/products`}", "redirect('/ht')", "const x = `/en?x`;"]) expect(offences(bad), bad).toHaveLength(1);
    for (const good of ['href="/products"', 'fetch("https://example.com/fr/docs")', 'const name = "fr";', 'import("./messages/fr/admin")', "// the old /fr/admin address", "`/${slug}`"]) expect(offences(good), good).toEqual([]);
  });
  it("finds none in what is shipped", () => {
    const scanned = [...files("src"), ...files("vite"), ...files("public"), "index.html"]
      .filter((f) => /\.(tsx?|jsx?|html|json|webmanifest|svg)$/.test(f))
      .filter((f) => !/\.test\.tsx?$|^src\/i18n\/messages\//.test(f) && !ANSWERS_FORMER_ADDRESSES.includes(f));
    expect(scanned.length).toBeGreaterThan(200);
    expect(scanned.flatMap((f) => offences(readFileSync(path.join(ROOT, f), "utf8")).map((line) => `${f}: ${line.trim()}`))).toEqual([]);
  });
});
