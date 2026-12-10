import type { pwa as fr } from "../fr/pwa";

/** Messages of the installable app / offline behaviour (see docs/pwa.md). Shown on the storefront AND in the administration. */
export const pwa: typeof fr = {
  pwa: {
    offlineTitle: "You are offline",
    offlineText: "The prices and availability shown may not be up to date. Ordering, tracking an order, signing in and the administration need a connection.",
    savedTitle: "Saved data",
    savedText: "The store is not responding: this information comes from your last visit and may not be up to date. No order can be sent right now.",
    installTitle: "Install Ana Dépôt",
    installText: "Add the store to your home screen to open it like an app.",
    install: "Install",
    notNow: "Not now",
    iosTitle: "Add to Home Screen",
    iosText: "Tap Safari's Share button, then “Add to Home Screen”.",
    dismiss: "Close",
    cartOffline: "Offline: this cart is an estimate saved on this device. Prices and availability have not been refreshed; they will be checked when the order is sent.",
    reserveOffline: "Ordering needs an Internet connection. Nothing is queued to be sent later: reconnect, then send your order.",
    lookupOffline: "Tracking an order needs an Internet connection.",
    availabilityUnchecked: "Availability not checked (saved data)",
  },
};
