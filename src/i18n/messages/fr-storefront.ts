import { adminCommon } from "./fr/admin-common";
import { api } from "./fr/api";
import { customer } from "./fr/customer";
import { legal } from "./fr/legal";
import { pwa } from "./fr/pwa";
import { store } from "./fr/store";
import { teamJoin } from "./fr/team-join";

/**
 * The French STOREFRONT dictionary: everything a public page can show, and nothing of the administration except the shared error wording
 * (`adminCommon`) and the invitee's "join the team" page (`adminTeam.join`). It is its own module so the storefront bundle never carries staff wording.
 */
export const frStorefront = { ...store, legal, ...customer, ...api, ...pwa, adminCommon, adminTeam: { join: teamJoin } };
