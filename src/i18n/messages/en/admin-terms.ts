import type { adminTerms as fr } from "../fr/admin-terms";

/** Administration: order terms (publishing the version customers accept). */
export const adminTerms: typeof fr = {
  adminTerms: {
    title: "Order terms",
    intro: "The terms your customers accept when they order. You write the text (the “Terms of sale” page or a link); here you only publish its version number, which is recorded with each order. Once a version is published, every order must accept it: the server refuses the others.",
    published: "Published: version {version}",
    notPublished: "No terms published",
    noneConsequence: "No acceptance is asked for: your customers can order without ticking a box. Publish a version if you want every order to accept your terms.",
    fromConfiguration: "This version comes from the server configuration. Publishing here replaces it.",
    version: "Terms version",
    versionHint: "A label of your choice, for example 2026-12. Change it when your terms change.",
    versionRequired: "Enter the terms version.",
    versionInvalid: "Use at most 40 characters: letters, digits, space, dot, hyphen.",
    link: "Link to the text",
    linkHint: "An address starting with https:// or a path on this site, for example /info/terms.",
    linkInvalid: "Enter an https:// address or a path on this site (/info/terms).",
    publish: "Publish",
    update: "Update",
    unpublish: "Stop asking for acceptance",
    conflict: "These terms were changed by someone else. Reload the page: nothing was overwritten.",
  },
};
