import type { InfoPageSlug } from "../../config/site";
import type { MessageKey } from "../../i18n/types";

const DESCRIPTIONS: Partial<Record<InfoPageSlug, MessageKey>> = {
  "how-it-works": "seo.infoHowDescription",
  delivery: "seo.infoDeliveryDescription",
  pickup: "seo.infoPickupDescription",
  contact: "seo.infoContactDescription",
  terms: "seo.infoTermsDescription",
  privacy: "seo.infoPrivacyDescription",
  returns: "seo.infoReturnsDescription",
  "reservation-policy": "seo.infoReservationDescription",
  cookies: "seo.infoCookiesDescription",
};

/** The meta description key of an information page (shared by the page and the build-time prerenderer). */
export const infoDescriptionKey = (slug: InfoPageSlug): MessageKey | undefined => DESCRIPTIONS[slug];
