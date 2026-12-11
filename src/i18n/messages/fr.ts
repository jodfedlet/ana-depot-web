import { frStorefront } from "./fr-storefront";
import { adminLive } from "./fr/admin-live";
import { admin } from "./fr/admin";
import { adminCatalog } from "./fr/admin-catalog";
import { adminOps } from "./fr/admin-ops";
import { adminTeam } from "./fr/admin-team";
import { adminNotif } from "./fr/admin-notif";
import { adminAlerts } from "./fr/admin-alerts";
import { adminTerms } from "./fr/admin-terms";
import { adminDelivery } from "./fr/admin-delivery";

/** French (default language), storefront + administration. This object DEFINES the message shape; `ht` must match it. */
export const fr = {
  ...frStorefront,
  ...adminLive,
  adminSecurity: adminTeam.adminSecurity,
  adminRole: adminTeam.adminRole,
  adminTeam: { ...adminTeam.adminTeam, ...frStorefront.adminTeam },
  ...adminNotif,
  ...adminAlerts,
  ...adminTerms,
  ...adminDelivery,
  admin: { ...admin, ...adminCatalog, ...adminOps },
};
