/**
 * Countries by ISO 3166-1 alpha-2 code: the 249 assigned codes, territories included (a customer may live in any of them). The API checks the same list
 * (`IsoCountries.java`). Codes are the only identifiers; names come from the browser's `Intl.DisplayNames` in the interface language, flags from the code.
 */
export const ISO_COUNTRY_CODES = (
  "AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM " +
  "CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN " +
  "IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG " +
  "NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN " +
  "TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW"
).split(" ");

export const HAITI = "HT";

const CODES = new Set(ISO_COUNTRY_CODES);
export const isCountryCode = (value: string): boolean => CODES.has(value);

export interface Country { code: string; name: string; flag: string }

/** Intl has no Haitian Creole country names: Creole uses the French ones (as dates do, see i18n/format.ts). */
const displayLocale = (locale: string) => (locale === "ht" ? "fr" : locale);

const namers = new Map<string, Intl.DisplayNames | null>();
function namer(locale: string): Intl.DisplayNames | null {
  const key = displayLocale(locale);
  if (!namers.has(key)) {
    try { namers.set(key, new Intl.DisplayNames([key], { type: "region", fallback: "code" })); } catch { namers.set(key, null); }
  }
  return namers.get(key)!;
}

/** "Haïti" in French, "Haiti" in English; the code itself if the browser cannot name it (never an invented name). */
export function countryName(code: string, locale: string): string {
  return namer(locale)?.of(code) ?? code;
}

/** 🇭🇹 from "HT": two regional indicator symbols. Decorative only (screen readers get the name). */
export function flagOf(code: string): string {
  return String.fromCodePoint(...[...code.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));
}

const lists = new Map<string, Country[]>();
/** Every country, alphabetically in the interface language. */
export function countries(locale: string): Country[] {
  const key = displayLocale(locale);
  let list = lists.get(key);
  if (!list) {
    const collator = new Intl.Collator(key, { sensitivity: "base" });
    list = ISO_COUNTRY_CODES.map((code) => ({ code, name: countryName(code, locale), flag: flagOf(code) })).sort((a, b) => collator.compare(a.name, b.name));
    lists.set(key, list);
  }
  return list;
}
