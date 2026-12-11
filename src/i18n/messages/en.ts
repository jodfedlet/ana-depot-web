import type { fr } from "./fr";
import { enStorefront } from "./en-storefront";
import { adminLive } from "./en/admin-live";
import { admin } from "./en/admin";
import { adminCatalog } from "./en/admin-catalog";
import { adminOps } from "./en/admin-ops";
import { adminTeam } from "./en/admin-team";
import { adminNotif } from "./en/admin-notif";
import { adminAlerts } from "./en/admin-alerts";
import { adminTerms } from "./en/admin-terms";
import { adminDelivery } from "./en/admin-delivery";

/** English, storefront + administration. Typed against the French shape, so a missing key will not compile. */
export const en: typeof fr = {
  ...enStorefront,
  ...adminLive,
  adminSecurity: adminTeam.adminSecurity,
  adminRole: adminTeam.adminRole,
  adminTeam: { ...adminTeam.adminTeam, ...enStorefront.adminTeam },
  ...adminNotif,
  ...adminAlerts,
  ...adminTerms,
  ...adminDelivery,
  admin: { ...admin, ...adminCatalog, ...adminOps },
};
