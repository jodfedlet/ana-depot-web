import type { fr } from "./fr";
import { adminLive } from "./ht/admin-live";
import { api } from "./ht/api";
import { admin } from "./ht/admin";
import { adminCatalog } from "./ht/admin-catalog";
import { adminOps } from "./ht/admin-ops";
import { adminTeam } from "./ht/admin-team";
import { adminNotif } from "./ht/admin-notif";
import { adminAlerts } from "./ht/admin-alerts";
import { adminTerms } from "./ht/admin-terms";
import { customer } from "./ht/customer";
import { pwa } from "./ht/pwa";
import { legal } from "./ht/legal";
import { store } from "./ht/store";

/** Haitian Creole. Typed against the French shape, so a missing key will not compile. */
export const ht: typeof fr = { ...store, legal, ...customer, ...api, ...pwa, ...adminLive, ...adminTeam, ...adminNotif, ...adminAlerts, ...adminTerms, admin: { ...admin, ...adminCatalog, ...adminOps } };
