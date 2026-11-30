import { adminLive } from "./fr/admin-live";
import { api } from "./fr/api";
import { admin } from "./fr/admin";
import { adminCatalog } from "./fr/admin-catalog";
import { adminOps } from "./fr/admin-ops";
import { adminTeam } from "./fr/admin-team";
import { adminNotif } from "./fr/admin-notif";
import { adminAlerts } from "./fr/admin-alerts";
import { adminTerms } from "./fr/admin-terms";
import { customer } from "./fr/customer";
import { pwa } from "./fr/pwa";
import { legal } from "./fr/legal";
import { store } from "./fr/store";

/** French (default language). This object DEFINES the message shape; `ht` must match it. */
export const fr = { ...store, legal, ...customer, ...api, ...pwa, ...adminLive, ...adminTeam, ...adminNotif, ...adminAlerts, ...adminTerms, admin: { ...admin, ...adminCatalog, ...adminOps } };
