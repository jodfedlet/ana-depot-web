// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { I18nProvider } from "@/i18n/provider";
import { Component as AuthErrorPage } from "./error";

/**
 * Regression (acceptance review 2026-12-08): after a cancelled/failed social sign-in the TAB TITLE still said "Ce lien ne fonctionne pas". The route announcer
 * (app/layouts/locale-layout.tsx) reads the title to screen readers on every navigation, so they heard e-mail-link wording for an OAuth failure.
 */
const show = (search: string) =>
  render(
    <MemoryRouter initialEntries={[`/fr/auth/error${search}`]}>
      <I18nProvider locale="fr" messages={fr as never}>
        <AuthErrorPage />
      </I18nProvider>
    </MemoryRouter>,
  );

describe("auth error page", () => {
  it("an OAuth failure uses the OAuth wording in the heading AND the title", () => {
    show("?reason=oauth");
    expect(screen.getByText(fr.auth.error.oauthTitle)).toBeTruthy();
    expect(document.title).toContain(fr.auth.error.oauthTitle);
    expect(document.title).not.toContain(fr.auth.error.title);
  });
  it("an e-mail link failure keeps the link wording", () => {
    show("?reason=verify");
    expect(screen.getByText(fr.auth.error.title)).toBeTruthy();
    expect(document.title).toContain(fr.auth.error.title);
  });
});
