/** Administrasyon: notifikasyon entèn ekip la (nouvo kòmand, resi pou verifye...). NATIVE REVIEW REQUIRED (docs/creole-review.md). */
export const adminAlerts: typeof import("../fr/admin-alerts").adminAlerts = {
  adminAlerts: {
    label: "Alèt ekip la",
    title: "Alèt ekip la",
    none: "Pa gen okenn alèt k ap tann.",
    open: "{count} alèt k ap tann",
    acknowledge: "Fè",
    acknowledgeOne: "Make alèt {reference} la kòm trete",
    acknowledgeAll: "Make tout kòm trete",
    actionFailed: "Aksyon an pa mache. Eseye ankò.",
    type: {
      RESERVATION_NEW: "Nouvo kòmand pou egzamine : {reference}",
      PAYMENT_REQUIRED: "Kòmand {reference} : kliyan an pral peye ak MonCash oswa NatCash",
      RECEIPT_SUBMITTED: "Resi pou verifye : kòmand {reference}",
      RECEIPT_RESUBMITTED: "Kliyan an voye yon nouvo resi : kòmand {reference}",
      PAYMENT_NEEDS_ATTENTION: "Peman pou trete : kòmand {reference} fini men gen yon peman ki gen rapò avè l",
      RESERVATION_CANCELLED_BY_CUSTOMER: "Kliyan an anile kòmand {reference}",
    },
  },
};
