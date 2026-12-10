import { savePreferences } from "@/lib/api/public";
import type { AppContextState } from "@/lib/auth/app-context";
import type { Me } from "@/lib/auth/me";
import { reportClientError } from "@/lib/observability/report";
import { type Locale, isLocale } from "./config";
import type { LocaleStore } from "./locale-store";

/**
 * The language of a signed-in person, kept in the account the API already stores preferences in (`GET /api/v1/me`, `PUT /api/v1/me/preferences`):
 *  - signing in applies the account's language, unless the person picked one during this visit — then THAT is saved to the account;
 *  - every later change of language is saved to the account.
 * Guests are covered by the local copy alone (src/i18n/preference.ts). A refused or failed save never blocks the interface; it is reported.
 */
export interface ContextSource {
  subscribe(listener: () => void): () => void;
  getSnapshot(): AppContextState;
  applyPreferences(preferences: Me["preferences"]): void;
}

export function syncAccountLocale(context: ContextSource, store: LocaleStore, save: typeof savePreferences = savePreferences): () => void {
  let appliedFor: string | null = null;
  let attempted: string | null = null;

  const push = (me: Me, locale: Locale) => {
    const key = `${me.userId}:${locale}`;
    if (me.preferences.locale === locale || attempted === key || !me.capabilities.includes("EDIT_PREFERENCES")) return;
    attempted = key; // one attempt per user and language: a refusal must not become a loop
    save({ currency: me.preferences.currency, locale })
      .then((saved) => context.applyPreferences({ currency: me.preferences.currency, locale: isLocale(saved.locale) ? saved.locale : null }))
      .catch((e: unknown) => reportClientError(e));
  };

  const run = () => {
    const state = context.getSnapshot();
    if (state.status === "guest") { appliedFor = null; attempted = null; return; }
    if (state.status !== "ready") return;
    const { me } = state;
    if (appliedFor !== me.userId) {
      appliedFor = me.userId;
      const preferred = me.preferences.locale;
      if (preferred && !store.chosenThisVisit()) { void store.adopt(preferred); return; }
      if (store.chosenThisVisit()) push(me, store.getSnapshot().locale);
    }
  };

  let current = store.getSnapshot().locale;
  const onLocale = () => {
    const next = store.getSnapshot().locale;
    if (next === current) return;
    current = next;
    const state = context.getSnapshot();
    if (state.status === "ready" && store.chosenThisVisit()) push(state.me, next);
  };

  const offContext = context.subscribe(run);
  const offLocale = store.subscribe(onLocale);
  run();
  return () => { offContext(); offLocale(); };
}
