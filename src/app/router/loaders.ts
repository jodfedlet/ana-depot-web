import { type LoaderFunctionArgs, redirect } from "react-router";
import { isLocale } from "@/i18n/config";
import { localeStore } from "@/i18n/locale-store";
import { PATH_ALIASES, legacyAuthTarget, legacyLocaleTarget } from "./legacy";

const currentHash = () => (typeof window !== "undefined" ? window.location.hash : "");

/**
 * Every canonical page: makes the storefront dictionary of the current language available. A `?lang=xx` (links in e-mails and from the payment provider, which
 * cannot know this device's choice) chooses that language and is removed from the address.
 */
export async function rootLoader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const lang = url.searchParams.get("lang");
  if (isLocale(lang)) {
    await localeStore.choose(lang);
    url.searchParams.delete("lang");
    throw redirect(`${url.pathname}${url.search}${currentHash()}`);
  }
  await localeStore.ensure("storefront");
  return null;
}

/** `/fr/...`, `/ht/...`, `/en/...`: keep the language the old address named, then go to the canonical URL. */
export async function legacyLocaleLoader({ request }: LoaderFunctionArgs) {
  const url = new URL(request.url);
  const target = legacyLocaleTarget(url.pathname, url.search, currentHash());
  if (!target) throw new Response("Not Found", { status: 404 });
  await localeStore.choose(target.locale);
  throw redirect(target.to);
}

export const legacyAuthLoader = (from: string) => ({ request }: LoaderFunctionArgs) =>
  redirect(legacyAuthTarget(from, new URL(request.url).search, currentHash()));

export const aliasLoader = (alias: string) => ({ request, params }: LoaderFunctionArgs) => {
  const to = Object.entries(params).reduce((path, [k, v]) => path.replace(`:${k}`, encodeURIComponent(v ?? "")), PATH_ALIASES[alias]);
  return redirect(`${to}${new URL(request.url).search}${currentHash()}`);
};
