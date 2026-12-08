import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";

/**
 * The last-resort boundary cannot load the dictionaries, so it carries static copies of existing entries. Regression guard (found in the acceptance review): its
 * Creole once drifted from the dictionary ("Paj sa a pa egziste" vs `errorPage.notFoundTitle`), i.e. new, unreviewed wording.
 */
const source = fs.readFileSync(path.join(import.meta.dirname, "route-error.tsx"), "utf8");
const pair = (a: string, b: string) => `${a} · ${b}`;

describe("RouteError static texts", () => {
  it.each([
    ["not-found title", pair(fr.errorPage.notFoundTitle, ht.errorPage.notFoundTitle)],
    ["not-found text", pair(fr.errorPage.notFoundText, ht.errorPage.notFoundText)],
    ["error title", pair(fr.errorPage.title, ht.errorPage.title)],
    ["error text", pair(fr.errorPage.text, ht.errorPage.text)],
    ["reload", pair(fr.adminCommon.reload, ht.adminCommon.reload)],
    ["home", pair(fr.catalog.home, ht.catalog.home)],
  ])("%s is the dictionary text in both languages", (_name, text) => {
    expect(source).toContain(text);
  });
});
