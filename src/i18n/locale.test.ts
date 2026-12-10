// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppContextState } from "@/lib/auth/app-context";
import type { Me } from "@/lib/auth/me";
import { syncAccountLocale } from "./account-locale";
import { LOCALE_COOKIE, LOCALE_STORAGE_KEY, type Locale } from "./config";
import { createLocaleStore } from "./locale-store";
import { initialLocale, readSavedLocale, saveLocale } from "./preference";
import type { ClientMessages } from "./provider";

vi.mock("@/lib/observability/report", () => ({ reportClientError: vi.fn() }));

afterEach(() => {
  window.localStorage.clear();
  document.cookie = `${LOCALE_COOKIE}=; path=/; max-age=0`;
});

const messages = (scope: string, locale: Locale) => ({ scope, locale }) as unknown as ClientMessages;
const load = { storefront: async (l: Locale) => messages("storefront", l), admin: async (l: Locale) => messages("admin", l) };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("which language is used", () => {
  it("is the saved choice, then the browser's languages, then English", () => {
    expect(initialLocale("ht", ["fr-FR"])).toBe("ht");
    expect(initialLocale(null, ["de-DE", "fr-CA", "en"])).toBe("fr");
    expect(initialLocale(null, ["ht-HT"])).toBe("ht");
    expect(initialLocale(null, ["de", "es"])).toBe("en");
    expect(initialLocale(null, [])).toBe("en");
  });
  it("is remembered on the device, and the cookie earlier releases wrote still counts", () => {
    saveLocale("ht");
    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe("ht");
    expect(readSavedLocale()).toBe("ht");
    window.localStorage.clear();
    expect(readSavedLocale()).toBe("ht");
  });
  it("ignores a saved value that is not a language", () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, "de");
    expect(readSavedLocale()).toBeNull();
  });
});

describe("locale store", () => {
  it("replaces every dictionary in use at once and saves the choice, without touching the address", async () => {
    const persist = vi.fn();
    const store = createLocaleStore(() => "en", load, persist);
    await store.ensure("storefront");
    await store.ensure("admin");
    const href = window.location.href;
    await store.choose("ht");
    expect(store.getSnapshot()).toEqual({ locale: "ht", messages: { storefront: messages("storefront", "ht"), admin: messages("admin", "ht") } });
    expect(persist).toHaveBeenCalledWith("ht");
    expect(window.location.href).toBe(href);
  });
  it("lets the later of two requests win even when the earlier one is slower", async () => {
    let release = () => {};
    const slow = { ...load, storefront: (l: Locale) => (l === "fr" ? new Promise<ClientMessages>((r) => { release = () => r(messages("storefront", l)); }) : load.storefront(l)) };
    const store = createLocaleStore(() => "en", slow, () => {});
    await store.ensure("storefront");
    const first = store.choose("fr");
    await store.choose("ht");
    release();
    await first;
    expect(store.getSnapshot().locale).toBe("ht");
  });
  it("keeps a dictionary a route asked for while a switch was loading", async () => {
    let release = () => {};
    const slow = { ...load, storefront: (l: Locale) => (l === "fr" ? new Promise<ClientMessages>((r) => { release = () => r(messages("storefront", l)); }) : load.storefront(l)) };
    const store = createLocaleStore(() => "en", slow, () => {});
    await store.ensure("storefront");
    const switching = store.choose("fr");
    await store.ensure("admin");
    release();
    await switching;
    expect(store.getSnapshot()).toEqual({ locale: "fr", messages: { storefront: messages("storefront", "fr"), admin: messages("admin", "fr") } });
  });
});

describe("account language", () => {
  const me = (locale: Locale | null, capabilities: string[] = ["EDIT_PREFERENCES"]) => ({ userId: "u1", preferences: { currency: null, locale }, capabilities }) as unknown as Me;
  function context(state: AppContextState) {
    const listeners = new Set<() => void>();
    let current = state;
    return {
      subscribe: (l: () => void) => { listeners.add(l); return () => listeners.delete(l); },
      getSnapshot: () => current,
      applyPreferences: vi.fn(),
      set(next: AppContextState) { current = next; listeners.forEach((l) => l()); },
    };
  }
  const ready = (m: Me) => ({ status: "ready", me: m }) as AppContextState;
  const saved = () => vi.fn(async (p: { currency?: string | null; locale?: string | null }) => p as never);

  it("is applied at sign-in", async () => {
    const store = createLocaleStore(() => "en", load, () => {});
    const save = saved();
    const source = context({ status: "guest" } as AppContextState);
    syncAccountLocale(source, store, save);
    source.set(ready(me("ht")));
    await flush();
    expect(store.getSnapshot().locale).toBe("ht");
    expect(save).not.toHaveBeenCalled();
  });
  it("is replaced by the language chosen during this visit, and later changes are saved too", async () => {
    const store = createLocaleStore(() => "en", load, () => {});
    await store.choose("fr");
    const save = saved();
    syncAccountLocale(context(ready(me("ht"))), store, save);
    await flush();
    expect(store.getSnapshot().locale).toBe("fr");
    await store.choose("en");
    await flush();
    expect(save.mock.calls.map(([p]) => p.locale)).toEqual(["fr", "en"]);
  });
  it("is not written without the capability, and a refused save is not retried in a loop", async () => {
    const store = createLocaleStore(() => "en", load, () => {});
    await store.choose("fr");
    const save = vi.fn(async () => { throw new Error("refused"); });
    syncAccountLocale(context(ready(me("ht", []))), store, save);
    await flush();
    expect(save).not.toHaveBeenCalled();
    const source = context(ready(me("ht")));
    syncAccountLocale(source, store, save);
    await flush();
    source.set(ready(me("ht")));
    await flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot().locale).toBe("fr");
  });
});
