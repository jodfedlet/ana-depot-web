import type { frStorefront } from "./fr-storefront";
import { adminCommon } from "./en/admin-common";
import { api } from "./en/api";
import { customer } from "./en/customer";
import { legal } from "./en/legal";
import { pwa } from "./en/pwa";
import { store } from "./en/store";
import { teamJoin } from "./en/team-join";

/** English storefront dictionary. Typed against the French shape, so a missing key will not compile. */
export const enStorefront: typeof frStorefront = { ...store, legal, ...customer, ...api, ...pwa, adminCommon, adminTeam: { join: teamJoin } };
