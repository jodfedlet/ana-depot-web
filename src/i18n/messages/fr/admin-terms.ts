/** Administration : conditions de commande (publication de la version que les clients acceptent). */
export const adminTerms = {
  adminTerms: {
    title: "Conditions de commande",
    intro: "Les conditions que vos clients acceptent en passant commande. Vous rédigez le texte (page « Conditions générales de vente » ou un lien) ; ici vous publiez seulement son numéro de version, enregistré avec chaque commande. Dès qu'une version est publiée, chaque commande doit l'accepter : le serveur refuse les autres.",
    published: "Publiées : version {version}",
    notPublished: "Aucune condition publiée",
    noneConsequence: "Aucune acceptation n'est demandée : vos clients peuvent commander sans cocher de case. Publiez une version si vous voulez que chaque commande accepte vos conditions.",
    fromConfiguration: "Cette version vient de la configuration du serveur. Publier ici la remplace.",
    version: "Version des conditions",
    versionHint: "Un repère de votre choix, par exemple 2026-12. Changez-le quand vos conditions changent.",
    versionRequired: "Indiquez la version des conditions.",
    versionInvalid: "Utilisez 40 caractères au plus : lettres, chiffres, espace, point, tiret.",
    link: "Lien vers le texte",
    linkHint: "Une adresse commençant par https:// ou un chemin de ce site, par exemple /info/terms.",
    linkInvalid: "Saisissez une adresse https:// ou un chemin de ce site (/info/terms).",
    publish: "Publier",
    update: "Mettre à jour",
    unpublish: "Ne plus demander d'acceptation",
    conflict: "Ces conditions ont été modifiées par quelqu'un d'autre. Rechargez la page : rien n'a été écrasé.",
  },
};
