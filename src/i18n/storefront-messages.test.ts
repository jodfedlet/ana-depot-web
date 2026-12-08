import { describe, expect, it } from "vitest";
import { loadMessages, loadStorefrontMessages } from "./dictionaries";

describe("the public dictionary carries no administration wording", () => {
  for (const locale of ["fr", "ht"] as const) {
    it(`${locale}: every administration group stays out of the storefront dictionary, except the two the storefront uses`, async () => {
      const store = (await loadStorefrontMessages(locale)) as unknown as Record<string, unknown>;
      const full = (await loadMessages(locale)) as unknown as Record<string, unknown>;
      const adminKeys = Object.keys(full).filter((k) => k === "admin" || k.startsWith("admin"));
      expect(adminKeys.length).toBeGreaterThan(5);
      for (const key of adminKeys) {
        if (key === "adminCommon") expect(store[key]).toEqual(full[key]);
        else if (key === "adminTeam") {
          expect(Object.keys(store[key] as object)).toEqual(["join"]); // the "join the team" page
          expect((store[key] as { join: unknown }).join).toEqual((full[key] as { join: unknown }).join);
        } else expect(store[key], `${locale}: ${key} must not reach the public pages`).toBeUndefined();
      }
    });

    it(`${locale}: the storefront dictionary is a fraction of the full one and has no staff screen text`, async () => {
      const store = JSON.stringify(await loadStorefrontMessages(locale));
      const full = JSON.stringify(await loadMessages(locale));
      expect(store.length).toBeLessThan(full.length * 0.7);
      for (const staffOnly of ["Créer de nouveaux codes", "Kreye nouvo kòd", "Inviter un collègue", "Envite yon kolèg", "Changer le rôle", "Chanje wòl la"]) expect(store).not.toContain(staffOnly);
    });

    it(`${locale}: every storefront key is identical to the full dictionary's`, async () => {
      const store = (await loadStorefrontMessages(locale)) as unknown as Record<string, unknown>;
      const full = (await loadMessages(locale)) as unknown as Record<string, unknown>;
      for (const key of Object.keys(store)) if (key !== "adminTeam") expect(store[key], key).toEqual(full[key]);
    });
  }
});
