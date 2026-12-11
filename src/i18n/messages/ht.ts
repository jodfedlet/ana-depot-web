import type { fr } from "./fr";
import { htStorefront } from "./ht-storefront";
import { adminLive } from "./ht/admin-live";
import { admin } from "./ht/admin";
import { adminCatalog } from "./ht/admin-catalog";
import { adminOps } from "./ht/admin-ops";
import { adminTeam } from "./ht/admin-team";
import { adminNotif } from "./ht/admin-notif";
import { adminAlerts } from "./ht/admin-alerts";
import { adminTerms } from "./ht/admin-terms";
import { adminDelivery } from "./ht/admin-delivery";

/** Haitian Creole, storefront + administration. Typed against the French shape, so a missing key will not compile. */
export const ht: typeof fr = {
  ...htStorefront,
  ...adminLive,
  adminSecurity: adminTeam.adminSecurity,
  adminRole: adminTeam.adminRole,
  adminTeam: { ...adminTeam.adminTeam, ...htStorefront.adminTeam },
  ...adminNotif,
  ...adminAlerts,
  ...adminTerms,
  ...adminDelivery,
  admin: { ...admin, ...adminCatalog, ...adminOps },
};
