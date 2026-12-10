import type { Locale } from "./config";
import type { frStorefront } from "./messages/fr-storefront";
import type { Messages } from "./types";

/**
 * Dictionaries are loaded per LANGUAGE and per SCOPE, each as its own lazily-loaded chunk, so a visitor downloads one language only and public pages never download
 * administration wording (the storefront dictionary is a separate module: `messages/<locale>-storefront.ts`).
 *  - `storefront`: everything a public page can show, plus `adminCommon` (shared error wording) and `adminTeam.join` (the invitee's "join the team" page).
 *  - `admin`: the full dictionary, loaded only by the /admin routes.
 */
export type StorefrontMessages = typeof frStorefront;

export async function loadStorefrontMessages(locale: Locale): Promise<StorefrontMessages> {
  if (locale === "ht") return (await import("./messages/ht-storefront")).htStorefront;
  if (locale === "en") return (await import("./messages/en-storefront")).enStorefront;
  return (await import("./messages/fr-storefront")).frStorefront;
}

export async function loadMessages(locale: Locale): Promise<Messages> {
  if (locale === "ht") return (await import("./messages/ht")).ht;
  if (locale === "en") return (await import("./messages/en")).en;
  return (await import("./messages/fr")).fr;
}
