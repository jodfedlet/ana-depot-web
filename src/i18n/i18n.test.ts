import { describe, expect, it } from "vitest";
import { en } from "./messages/en";
import { fr } from "./messages/fr";
import { ht } from "./messages/ht";
import { localeNames, negotiateLocale } from "./config";
import { formatDate, formatDateTime } from "./format";
import { createT } from "./types";

type Node = string | { [k: string]: Node };
function flatten(node: Node, prefix = ""): Record<string, string> {
  if (typeof node === "string") return { [prefix]: node };
  return Object.entries(node).reduce((acc, [k, v]) => ({ ...acc, ...flatten(v, prefix ? `${prefix}.${k}` : k) }), {} as Record<string, string>);
}
const frFlat = flatten(fr as unknown as Node);
const htFlat = flatten(ht as unknown as Node);
const enFlat = flatten(en as unknown as Node);
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
// Keys that may legitimately be identical or empty in both languages
const SAME_OK = /history\.entry$|\.(moncash|natcash)$|^common\.sample$|catalog\.(minPlaceholder|maxPlaceholder)|product\.off$|reserve\.payment\.(moncash|natcash)|\.(min|max)$|^catalog\.sort\.name-asc$/;

describe("translations", () => {
  it("has exactly the same keys in French, Haitian Creole and English", () => {
    expect(Object.keys(htFlat).sort()).toEqual(Object.keys(frFlat).sort());
    expect(Object.keys(enFlat).sort()).toEqual(Object.keys(frFlat).sort());
  });
  it("has no empty messages", () => {
    for (const [k, v] of [...Object.entries(frFlat), ...Object.entries(htFlat), ...Object.entries(enFlat)]) expect(v.trim(), k).not.toBe("");
  });
  it("uses the same {placeholders} in every language", () => {
    for (const k of Object.keys(frFlat)) {
      expect(placeholders(htFlat[k]), `ht ${k}`).toBe(placeholders(frFlat[k]));
      expect(placeholders(enFlat[k]), `en ${k}`).toBe(placeholders(frFlat[k]));
    }
  });
  it("does not leave English identical to French (an untranslated string)", () => {
    const sameInBoth = /^(Administration|Notifications|Instructions|Description|Pagination|Page \{[a-z]+\}.*|Contact|\{[a-z]+\}.*|version \{version\}|Invitations|Image \{n\})$/;
    const untranslated = Object.keys(frFlat).filter((k) => frFlat[k] === enFlat[k] && frFlat[k].length > 8 && !SAME_OK.test(k) && !sameInBoth.test(frFlat[k]));
    expect(untranslated).toEqual([]);
  });
  it("keeps French and Creole words out of the English interface", () => {
    const leaked = Object.entries(enFlat).filter(([, v]) => /\b(votre|vous|commande[zr]?|magasin|ou pa|nou)\b/i.test(v));
    expect(leaked.map(([k]) => k)).toEqual([]);
  });
  it("does not leave Haitian Creole identical to French (an untranslated string)", () => {
    const untranslated = Object.keys(frFlat).filter((k) => frFlat[k] === htFlat[k] && frFlat[k].length > 12 && !SAME_OK.test(k));
    expect(untranslated).toEqual([]);
  });
  it("keeps the two languages out of each other (no French article words in ht UI text)", () => {
    const leaked = Object.entries(htFlat).filter(([k, v]) => !/\.(languageName)/.test(k) && /\b(votre|vous|réservation|retrait)\b/i.test(v));
    expect(leaked.map(([k]) => k)).toEqual([]);
  });
});

describe("home positioning: Ana Dépôt is a general-merchandise store, not a specialist", () => {
  // The hero must not name a product specialty, in either language (the illustration alt text may list several categories).
  const SPECIALTY = {
    fr: /matelas|meuble|literie|draps?\b|quincaillerie|mat[ée]riaux|construction|chaussure|v[êe]tement|cuisine|maison|ameublement|d[ée]coration/i,
    ht: /matla|m[èe]b|dra\b|dra |kay\b|matery[èe]l|konstriksyon|soulye|rad\b|kizin|dekorasyon/i,
  };
  const MARKETPLACE = { fr: /marketplace|place de march[ée]|vendeurs/i, ht: /marketplace|machann yo|plizy[èe] machann/i };
  const heroKeys = ["eyebrow", "title", "description", "primary", "secondary"] as const;
  const copy = (m: typeof fr | typeof ht) => heroKeys.map((k) => m.home.hero[k]).join(" | ");

  it("names no single product category or specialty in the hero (fr and ht)", () => {
    expect(copy(fr)).not.toMatch(SPECIALTY.fr);
    expect(copy(ht)).not.toMatch(SPECIALTY.ht);
    expect(copy(fr)).not.toMatch(MARKETPLACE.fr);
    expect(copy(ht)).not.toMatch(MARKETPLACE.ht);
  });
  // Business model corrected by the owner on 2026-12-10: an ecommerce store with delivery and pickup, not a reservation waiting for the store's confirmation.
  it("states ordering, paying and receiving, never a store confirmation to wait for, and explains quantity pricing with the products", () => {
    expect(fr.home.hero.title).toMatch(/commandez en ligne/i);
    expect(fr.home.hero.description).toMatch(/commande/i);
    for (const k of ["title", "titleDelivery", "description", "descriptionDelivery"] as const) {
      expect(fr.home.hero[k], k).not.toMatch(/confirm/i);
      expect(ht.home.hero[k], k).not.toMatch(/konfim/i);
    }
    // delivery is only announced by the variants shown while the store delivers
    expect(fr.home.hero.descriptionDelivery).toMatch(/chez vous/i);
    expect(fr.home.hero.descriptionDelivery).toMatch(/magasin/i);
    expect(`${fr.home.hero.title} ${fr.home.hero.description}`).not.toMatch(/livr|chez vous/i);
    expect(`${ht.home.hero.title} ${ht.home.hero.description}`).not.toMatch(/livr|lakay/i);
    expect(fr.home.hero.description).toMatch(/payez/i);
    expect(fr.home.hero.description).toMatch(/retir/i);
    expect(fr.home.promo.title).toMatch(/unit[ée]|quantit[ée]/i);
    expect(ht.home.hero.title).toMatch(/k[òo]mand/i);
    expect(ht.home.hero.description).toMatch(/k[òo]mand/i);
    expect(ht.home.hero.description).toMatch(/peye/i);
    expect(ht.home.hero.description).toMatch(/pran/i);
    expect(ht.home.promo.title).toMatch(/detay|kantite|gwo/i);
  });
  it("keeps the hero headline short and the same story in both languages", () => {
    expect(fr.home.hero.title.length).toBeLessThanOrEqual(60);
    expect(ht.home.hero.title.length).toBeLessThanOrEqual(60);
    // the illustration description lists several categories, never just one
    expect(fr.home.hero.imageAlt.split(/,|—|et/).length).toBeGreaterThanOrEqual(5);
    expect(ht.home.hero.imageAlt.split(/,|—|ak/).length).toBeGreaterThanOrEqual(5);
  });
  it("describes the store in the site metadata as retail and wholesale without naming a specialty", () => {
    expect(fr.site.description).not.toMatch(SPECIALTY.fr);
    expect(ht.site.description).not.toMatch(SPECIALTY.ht);
    expect(fr.announcement.message).not.toMatch(SPECIALTY.fr);
  });
});

describe("translator", () => {
  it("interpolates and picks plural forms per language", () => {
    const tf = createT(fr, "fr");
    const th = createT(ht, "ht");
    expect(tf("catalog.count", { count: 1 })).toBe("1 produit");
    expect(tf("catalog.count", { count: 0 })).toBe("0 produit");
    expect(tf("catalog.count", { count: 5 })).toBe("5 produits");
    expect(th("catalog.count", { count: 5 })).toBe("5 pwodwi");
    expect(tf("reserve.review.title")).toBe("Vérifiez votre commande");
    expect(th("status.ready_for_pickup")).toBe("Pare pou pran");
  });
});

describe("locale helpers", () => {
  it("takes the first supported language of the browser's list, English otherwise", () => {
    expect(negotiateLocale(["ht-HT", "en"])).toBe("ht");
    expect(negotiateLocale(["es-DO", "fr-FR", "en"])).toBe("fr");
    expect(negotiateLocale(["en-US"])).toBe("en");
    expect(negotiateLocale(["es", "pt-BR"])).toBe("en");
    expect(negotiateLocale([])).toBe("en");
  });
  it("labels the languages Français, Kreyòl and English, never KR", () => {
    expect(localeNames.ht.short).toBe("Kreyòl");
    expect(localeNames.fr.short).toBe("Français");
    expect(localeNames.en.short).toBe("English");
  });
});

describe("date formatting", () => {
  it("uses Haitian Creole month names (Intl has no ht data) in the store time zone", () => {
    expect(formatDate("2026-11-14T15:20:00Z", "ht")).toBe("14 novanm 2026");
    expect(formatDate("2026-11-14T15:20:00Z", "fr")).toBe("14 novembre 2026");
    expect(formatDateTime("2026-11-14T15:20:00Z", "ht", "short")).toBe("14 nov. 2026 · 10:20"); // UTC-5 in November
    expect(formatDate("2026-03-02T12:00:00Z", "ht", "short")).toBe("2 mas 2026");
  });
  it("uses English month names for English", () => {
    expect(formatDate("2026-11-14T15:20:00Z", "en")).toContain("November");
  });
});

describe("payment messaging: a way to pay is named only when the backend lists it, and no sentence presents the store as pay-at-pickup only", () => {
  // Sentences shown whatever the store has enabled: they must be true with any set of methods, so they name none. The enabled ones are listed at run time (payNotice.online / later / orLater).
  const GENERAL = /^(announcement\.message|site\.description|payNotice\.generic|seo\.|home\.(hero|points|strip|receiving|delivery|pickup)\.|info\.howSteps\.|cart\.(note|reserve|guest)|product\.(buyNow|deliveryInfo|pickupAndPayment)|reserve\.confirmation\.|reserve\.review\.t)/;
  const METHOD = { fr: /\bcarte\b|Stripe|MonCash|NatCash|espèces/i, ht: /\bkat\b|Stripe|MonCash|NatCash|lajan kach/i, en: /\bcard\b|Stripe|MonCash|NatCash|\bcash\b/i };

  for (const [lang, flat] of [["fr", frFlat], ["ht", htFlat], ["en", enFlat]] as const) {
    it(`${lang}: general wording names no payment method`, () => {
      const keys = Object.keys(flat).filter((k) => GENERAL.test(k));
      expect(keys.length).toBeGreaterThan(30);
      for (const k of keys) expect(flat[k], `${lang} ${k}`).not.toMatch(METHOD[lang]);
      for (const k of ["payNotice.online", "payNotice.later", "payNotice.orLater"]) expect(flat[k], `${lang} ${k}`).toContain("{list}");
    });
    it(`${lang}: card, cash at pickup and cash on delivery are three different things`, () => {
      const card = flat["paymentMethod.stripe_checkout"];
      const pickup = flat["paymentMethod.cash_at_pickup"];
      const delivery = flat["paymentMethod.cash_on_delivery"];
      expect(new Set([card, pickup, delivery]).size).toBe(3);
      expect(card).toMatch(lang === "fr" ? /carte/i : lang === "ht" ? /\bkat\b/i : /\bcard\b/i);
      expect(card).not.toMatch(lang === "fr" ? /espèces/i : lang === "ht" ? /lajan kach/i : /\bcash\b/i);
      for (const cash of [pickup, delivery]) expect(cash).not.toMatch(lang === "fr" ? /carte/i : lang === "ht" ? /\bkat\b/i : /\bcard\b/i);
    });
  }

  it("the phrases reported as misleading no longer exist anywhere in the customer catalogs", () => {
    const customerFacing = ([k]: [string, string]) => !k.startsWith("admin");
    for (const [k, v] of [...Object.entries(frFlat), ...Object.entries(htFlat)].filter(customerFacing)) {
      for (const gone of [
        /Aucun paiement en ligne n'est demandé/, /Le paiement se fait en espèces, au magasin/, /Yo pa mande w peye sou entènèt\./,
        /La commande en ligne n'est pas encore ouverte/i, /préparer votre panier/i, /confirme votre commande avant le retrait/i,
        /Vous payez au magasin, au moment du retrait/i, /Aucun paiement (n'est demandé )?à la commande/i, /Rien n'est payé maintenant/i, /Retirez au magasin\./i,
      ]) expect(v, k).not.toMatch(gone);
    }
  });
});

// Owner decision 2026-12-11: the storefront never broadcasts that online ordering or payment is suspended. Only the checkout says, at the step concerned and in a
// neutral voice, that no way to receive an order is offered. What may still say "paused": a customer's own suspended account and one delivery zone at checkout.
describe("store availability: no customer-facing suspension notice", () => {
  const ALLOWED = /^(apiErrors\.(account_suspended|delivery_zone_paused)|account\.suspended\.|reserve\.fulfillment\.status\.ZONE_PAUSED)/;
  const SUSPENDED = {
    fr: /suspendu|ne (peut|pouvons) pas (prendre|accepter) (de |votre )?commande|commandes? en ligne (sont |est )?(ferm|indisponible|arr[êe]t)|r[ée]servation uniquement/i,
    ht: /sispann|pa ka pran k[òo]mand|k[òo]mand sou ent[èe]n[èe]t (f[èe]men|pa disponib)/i,
    en: /suspended|paused|cannot (take|accept) (your )?orders?|online order(s|ing)? (is |are )?(closed|unavailable|paused)|reservations? only/i,
  };
  for (const [lang, flat] of [["fr", frFlat], ["ht", htFlat], ["en", enFlat]] as const) {
    it(`${lang}: no customer message says ordering, payment or the store is suspended`, () => {
      const found = Object.entries(flat).filter(([k, v]) => !k.startsWith("admin") && !ALLOWED.test(k) && SUSPENDED[lang].test(v)).map(([k]) => k);
      expect(found).toEqual([]);
    });
  }
  it("the checkout's 'nothing offered' line is neutral and exists in every language", () => {
    for (const flat of [frFlat, htFlat, enFlat]) expect(flat["reserve.fulfillment.noneOffered"]).toBeTruthy();
    expect(frFlat["reserve.fulfillment.noneOffered"]).not.toMatch(SUSPENDED.fr);
  });
});
