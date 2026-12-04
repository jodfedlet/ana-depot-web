"use client";

import { useEffect } from "react";
import { LOCALE_COOKIE, isLocale, negotiateLocale } from "@/i18n/config";

/**
 * Served at `/` and (by a Pages rewrite) at every URL without a language. The language is chosen in the browser, as the saved cookie says, else the
 * browser's languages, else French; path, query and fragment are kept. The target is always `/<locale>…` on this origin.
 */
export default function LocaleRedirectPage() {
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    const saved = document.cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${LOCALE_COOKIE}=`))?.slice(LOCALE_COOKIE.length + 1);
    const locale = isLocale(saved) ? saved : negotiateLocale((navigator.languages?.length ? navigator.languages : [navigator.language]).join(","));
    window.location.replace(`/${locale}${pathname === "/" ? "" : pathname}${search}${hash}`);
  }, []);

  return (
    <main role="status" aria-live="polite" className="container-page py-16 text-center">
      <p className="text-body">Ana Dépôt — redirection vers la boutique…</p>
      <p className="text-body mt-2">Ana Dépôt — w ap redireksyonnen sou boutik la…</p>
    </main>
  );
}
