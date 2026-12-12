import { describe, expect, it } from "vitest";
import { en } from "@/i18n/messages/en";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";
import { TYPES } from "./notifications";

/** The notification types the API records (NotificationType.java). A type without a label showed its raw key on the administration's message list. */
const SERVER_TYPES = ["RESERVATION_SUBMITTED", "RESERVATION_CONFIRMED", "RESERVATION_REJECTED", "RESERVATION_PREPARING", "RESERVATION_READY_FOR_PICKUP", "RESERVATION_OUT_FOR_DELIVERY", "RESERVATION_DELIVERY_FAILED", "RESERVATION_COLLECTED", "RESERVATION_CANCELLED",
  "RESERVATION_EXPIRED", "RESERVATION_EXPIRING", "RESERVATION_CANCELLED_BY_CUSTOMER", "PAYMENT_RECEIVED", "PAYMENT_FAILED", "CHECKOUT_EXPIRED", "MANUAL_PAYMENT_INSTRUCTIONS", "MANUAL_PAYMENT_RECEIPT_SUBMITTED",
  "MANUAL_PAYMENT_UNDER_REVIEW", "MANUAL_PAYMENT_REJECTED", "MANUAL_PAYMENT_RESUBMISSION_REQUESTED", "CUSTOMER_WELCOME", "STAFF_WELCOME", "ADMIN_WELCOME", "ACCOUNT_INVITATION"];

describe("notification type labels", () => {
  it("offers and names every type the server records, in every language", () => {
    expect([...TYPES].sort()).toEqual([...SERVER_TYPES].sort());
    for (const messages of [fr, ht, en]) for (const type of SERVER_TYPES) expect((messages.adminNotif.type as Record<string, string>)[type], type).toBeTruthy();
  });
});
