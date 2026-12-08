import type { frStorefront } from "./fr-storefront";
import { adminCommon } from "./ht/admin-common";
import { api } from "./ht/api";
import { customer } from "./ht/customer";
import { legal } from "./ht/legal";
import { pwa } from "./ht/pwa";
import { store } from "./ht/store";
import { teamJoin } from "./ht/team-join";

/** Haitian Creole storefront dictionary. Typed against the French shape, so a missing key will not compile. */
export const htStorefront: typeof frStorefront = { ...store, legal, ...customer, ...api, ...pwa, adminCommon, adminTeam: { join: teamJoin } };
