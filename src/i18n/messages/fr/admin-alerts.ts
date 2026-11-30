/** Administration : notifications internes de l'équipe (nouvelle commande, reçu à vérifier...). */
export const adminAlerts = {
  adminAlerts: {
    label: "Alertes de l'équipe",
    title: "Alertes de l'équipe",
    none: "Aucune alerte en attente.",
    open: "{count} alerte(s) en attente",
    acknowledge: "Fait",
    acknowledgeOne: "Marquer l'alerte {reference} comme traitée",
    acknowledgeAll: "Tout marquer comme traité",
    actionFailed: "L'action a échoué. Réessayez.",
    type: {
      RESERVATION_NEW: "Nouvelle commande à examiner : {reference}",
      PAYMENT_REQUIRED: "Commande {reference} : le client va payer avec MonCash ou NatCash",
      RECEIPT_SUBMITTED: "Reçu à vérifier : commande {reference}",
      RECEIPT_RESUBMITTED: "Nouveau reçu envoyé par le client : commande {reference}",
      PAYMENT_NEEDS_ATTENTION: "Paiement à traiter : la commande {reference} est terminée mais un paiement la concerne",
      RESERVATION_CANCELLED_BY_CUSTOMER: "Le client a annulé la commande {reference}",
    },
  },
};
