/** Store identity and navigation. Labels are message keys (see src/i18n/messages). */
export const siteConfig: {
  name: string;
  /** A real sentence shows the bar. `false` hides it. */
  showAnnouncement: false | string;
  announcementHref: string;
} = {
  name: "Ana Dépôt",
  showAnnouncement: false,
  announcementHref: "/info/how-it-works",
};

/** Information pages. Policy pages are full drafts. Pickup and contact show the live store settings. */
export const infoPages = {
  "how-it-works": { key: "info.howItWorks", kind: "how" },
  delivery: { key: "info.delivery", kind: "delivery" },
  pickup: { key: "info.pickup", kind: "pickup" },
  contact: { key: "info.contact", kind: "pickup" },
  terms: { key: "info.terms", kind: "policy", article: "terms" },
  privacy: { key: "info.privacy", kind: "policy", article: "privacy" },
  returns: { key: "info.returns", kind: "policy", article: "returns" },
  "reservation-policy": { key: "info.reservationPolicy", kind: "policy", article: "reservation" },
  cookies: { key: "info.cookies", kind: "policy", article: "cookies" },
} as const;
export type InfoPageSlug = keyof typeof infoPages;
export type InfoArticle = (typeof infoPages)[InfoPageSlug] extends { article: infer A } ? A : never;
