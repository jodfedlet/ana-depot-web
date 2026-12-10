import { describe, expect, it } from "vitest";
import { locales } from "@/i18n/config";
import { en } from "@/i18n/messages/en";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";
import { ROUTE_ERROR_TEXT } from "./route-error";

/**
 * The last-resort boundary cannot load the dictionaries, so it carries static copies of existing entries. Regression guard (found in the acceptance review): its
 * Creole once drifted from the dictionary ("Paj sa a pa egziste" vs `errorPage.notFoundTitle`), i.e. new, unreviewed wording.
 */
const dictionaries = { fr, ht, en };

describe("RouteError static texts", () => {
  it.each(locales)("%s: every text is the dictionary text", (locale) => {
    const t = dictionaries[locale];
    expect(ROUTE_ERROR_TEXT[locale]).toEqual({
      notFoundTitle: t.errorPage.notFoundTitle,
      notFoundText: t.errorPage.notFoundText,
      title: t.errorPage.title,
      text: t.errorPage.text,
      reload: t.adminCommon.reload,
      home: t.catalog.home,
    });
  });
});
