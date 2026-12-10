import { useSyncExternalStore } from "react";
import type { Locale } from "./config";
import { loadMessages, loadStorefrontMessages } from "./dictionaries";
import { initialLocale, saveLocale } from "./preference";
import type { ClientMessages } from "./provider";

/**
 * The current language and its dictionaries, as one external store. Changing the language replaces the dictionaries IN PLACE: no navigation, no reload and no
 * remount, so the URL, the query string, form input, open dialogs, scroll position and the session are all untouched.
 *
 * `storefront` is what public pages need; `admin` (the full dictionary) is loaded only once an /admin route asks for it, and from then on follows the language.
 */
export type Scope = "storefront" | "admin";
export interface LocaleSnapshot {
  locale: Locale;
  messages: Partial<Record<Scope, ClientMessages>>;
}

const loaders: Record<Scope, (l: Locale) => Promise<ClientMessages>> = {
  storefront: (l) => loadStorefrontMessages(l) as unknown as Promise<ClientMessages>,
  admin: (l) => loadMessages(l) as unknown as Promise<ClientMessages>,
};

export function createLocaleStore(start: () => Locale, load = loaders, persist: (l: Locale) => void = saveLocale) {
  let snapshot: LocaleSnapshot | null = null;
  const scopes = new Set<Scope>();
  const listeners = new Set<() => void>();
  let requested: Locale | null = null;
  let chosenThisVisit = false;

  const get = (): LocaleSnapshot => (snapshot ??= { locale: start(), messages: {} });
  const publish = (next: LocaleSnapshot) => {
    snapshot = next;
    listeners.forEach((l) => l());
  };

  /** Switches once every dictionary in use has arrived, so a screen never mixes two languages. A later request wins over an earlier, slower one. */
  const switchTo = async (locale: Locale): Promise<void> => {
    requested = locale;
    if (get().locale === locale) return;
    const loaded = new Map<Scope, ClientMessages>();
    // a route may ask for another dictionary while these are loading: repeat until every scope in use is covered
    for (let missing = [...scopes]; missing.length > 0; missing = [...scopes].filter((s) => !loaded.has(s))) {
      await Promise.all(missing.map(async (s) => loaded.set(s, await load[s](locale))));
      if (requested !== locale) return;
    }
    publish({ locale, messages: Object.fromEntries(loaded) });
  };

  return {
    getSnapshot: get,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** The person asked for this language (selector, old locale URL, `?lang=`): saved, and it wins over the account preference during this visit. */
    choose(locale: Locale): Promise<void> {
      chosenThisVisit = true;
      persist(locale);
      return switchTo(locale);
    },
    /** The signed-in account's saved preference: remembered on this device too. */
    adopt(locale: Locale): Promise<void> {
      persist(locale);
      return switchTo(locale);
    },
    chosenThisVisit: () => chosenThisVisit,
    /** Makes sure the dictionary of `scope` is available for the current language (route loaders call this before rendering). */
    async ensure(scope: Scope): Promise<void> {
      scopes.add(scope);
      while (!get().messages[scope]) {
        const locale = get().locale;
        const messages = await load[scope](locale);
        if (get().locale === locale) publish({ locale, messages: { ...get().messages, [scope]: messages } });
      }
    },
  };
}

export type LocaleStore = ReturnType<typeof createLocaleStore>;
export const localeStore: LocaleStore = createLocaleStore(() => initialLocale());

export function useLocaleSnapshot(): LocaleSnapshot {
  return useSyncExternalStore(localeStore.subscribe, localeStore.getSnapshot, localeStore.getSnapshot);
}
