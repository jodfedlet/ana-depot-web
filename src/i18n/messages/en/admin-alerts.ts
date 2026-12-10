import type { adminAlerts as fr } from "../fr/admin-alerts";

/** Administration: internal team notifications (new order, receipt to check...). */
export const adminAlerts: typeof fr = {
  adminAlerts: {
    label: "Team alerts",
    title: "Team alerts",
    none: "No alerts waiting.",
    open: "{count} alert(s) waiting",
    acknowledge: "Done",
    acknowledgeOne: "Mark alert {reference} as handled",
    acknowledgeAll: "Mark all as handled",
    actionFailed: "The action failed. Please try again.",
    type: {
      RESERVATION_NEW: "New order to review: {reference}",
      PAYMENT_REQUIRED: "Order {reference}: the customer will pay with MonCash or NatCash",
      RECEIPT_SUBMITTED: "Receipt to check: order {reference}",
      RECEIPT_RESUBMITTED: "New receipt sent by the customer: order {reference}",
      PAYMENT_NEEDS_ATTENTION: "Payment to handle: order {reference} is closed but a payment concerns it",
      RESERVATION_CANCELLED_BY_CUSTOMER: "The customer cancelled order {reference}",
    },
  },
};
