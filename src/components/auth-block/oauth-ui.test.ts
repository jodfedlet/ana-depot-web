import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";
import { I18nProvider } from "@/i18n/provider";
import type { OAuthProviderId } from "@/lib/auth/oauth-providers";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined, replace: () => undefined, refresh: () => undefined, prefetch: () => undefined }), usePathname: () => "/fr/auth/login" }));
vi.mock("next/link", () => ({ default: ({ href, children, ...rest }: { href: string; children: unknown }) => createElement("a", { href, ...rest }, children as never) }));

const { LoginForm } = await import("./login-form");
const { SignUpForm } = await import("./sign-up-form");
const { OAuthProviderButtons } = await import("./oauth-provider-buttons");

type Locale = "fr" | "ht";
const dictionaries = { fr, ht };
// eslint-disable-next-line react/no-children-prop -- the provider's props are typed with `children` required; createElement's overloads cannot express it as a 3rd argument here
const render = (locale: Locale, node: React.ReactElement) => renderToStaticMarkup(createElement(I18nProvider, { locale, messages: dictionaries[locale] as never, children: node }));
const buttons = (html: string) => [...html.matchAll(/data-provider="([^"]+)"/g)].map((m) => m[1]);
const cards = (html: string) => (html.match(/data-slot="card"/g) ?? []).length;
const DIVIDER = { fr: "Ou continuer avec", ht: "Oswa kontinye ak" };

describe("one card: e-mail form, divider, provider buttons", () => {
  for (const locale of ["fr", "ht"] as Locale[]) {
    for (const [name, Form] of [["sign-in", LoginForm], ["sign-up", SignUpForm]] as const) {
      it(`${locale} ${name}: no provider -> the e-mail form only, no divider, no empty section`, () => {
        const html = render(locale, createElement(Form, { providers: [] }));
        expect(cards(html)).toBe(1);
        expect(html).toContain("<form");
        expect(buttons(html)).toEqual([]);
        expect(html).not.toContain(DIVIDER[locale]);
        expect(html).not.toContain('data-slot="oauth-providers"');
        expect(html).not.toContain('role="separator"');
      });

      it(`${locale} ${name}: one provider`, () => {
        const html = render(locale, createElement(Form, { providers: ["google"] as OAuthProviderId[] }));
        expect(buttons(html)).toEqual(["google"]);
        expect(html).toContain(DIVIDER[locale]);
        expect(html).toContain(locale === "fr" ? "Continuer avec Google" : "Kontinye ak Google");
      });

      it(`${locale} ${name}: several providers share the SAME card, after the e-mail form and the divider`, () => {
        const providers = ["google", "apple", "facebook", "github"] as OAuthProviderId[];
        const html = render(locale, createElement(Form, { providers }));
        expect(cards(html)).toBe(1);
        expect(buttons(html)).toEqual(providers);
        const form = html.indexOf("<form"), divider = html.indexOf(DIVIDER[locale]), firstButton = html.indexOf("data-provider=");
        expect(form).toBeGreaterThan(-1);
        expect(form).toBeLessThan(divider);
        expect(divider).toBeLessThan(firstButton);
        expect(html.match(/<form/g)).toHaveLength(1);                       // the buttons are not a second form
        expect(html).not.toContain("Microsoft");                           // only what was configured
      });

      it(`${locale} ${name}: the list follows the configuration with no change to the components`, () => {
        const a = render(locale, createElement(Form, { providers: ["google"] as OAuthProviderId[] }));
        const b = render(locale, createElement(Form, { providers: ["google", "apple", "facebook"] as OAuthProviderId[] }));
        expect(buttons(a)).toEqual(["google"]);
        expect(buttons(b)).toEqual(["google", "apple", "facebook"]);
      });

      it(`${locale} ${name}: e-mail provider off -> only the buttons (no form, no divider)`, () => {
        const html = render(locale, createElement(Form, { providers: ["google", "azure"] as OAuthProviderId[], showEmail: false }));
        expect(cards(html)).toBe(1);
        expect(html).not.toContain("<form");
        expect(html).not.toContain('role="separator"');
        expect(buttons(html)).toEqual(["google", "azure"]);
      });
    }
  }

  it("providers without a dedicated mark, and custom ones, render as generic buttons (configuration only)", () => {
    const html = render("fr", createElement(OAuthProviderButtons, { providers: ["discord", "custom:acme-sso", "workos"] as OAuthProviderId[] }));
    expect(buttons(html)).toEqual(["discord", "custom:acme-sso", "workos"]);
    expect(html).toContain("Continuer avec Discord");
    expect(html).toContain("Continuer avec Acme Sso");
    expect(html).toContain("Continuer avec WorkOS");
  });

  it("buttons are accessible: visible text names the provider, the mark is decorative, targets are real buttons", () => {
    const html = render("fr", createElement(OAuthProviderButtons, { providers: ["google"] as OAuthProviderId[] }));
    expect(html).toMatch(/<button[^>]*type="button"[^>]*data-provider="google"/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain("Continuer avec Google");
  });

  it("an empty list renders nothing at all", () => {
    expect(render("fr", createElement(OAuthProviderButtons, { providers: [] }))).toBe("");
  });

  it("password recovery and verification stay where they were: the forgot-password link is in the sign-in form", () => {
    const html = render("fr", createElement(LoginForm, { providers: ["google"] as OAuthProviderId[] }));
    expect(html).toContain("/fr/auth/forgot-password");
    expect(html).toContain("/fr/auth/sign-up");
    expect(render("fr", createElement(SignUpForm, { providers: ["google"] as OAuthProviderId[] }))).toContain("/fr/auth/login");
  });
});
