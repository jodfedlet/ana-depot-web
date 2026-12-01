import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { ht } from "@/i18n/messages/ht";
import { I18nProvider } from "@/i18n/provider";
import { ApiError } from "@/lib/api/http";
import { ApiErrorState } from "./api-error";

const dictionaries = { fr, ht };
const render = (locale: "fr" | "ht", error: ApiError) => renderToStaticMarkup(
  <I18nProvider locale={locale} messages={dictionaries[locale]}>
    <ApiErrorState error={error} />
  </I18nProvider>,
);

describe("customer-safe API errors", () => {
  it.each([
    ["fr", "Impossible de charger les produits pour le moment. Veuillez réessayer."],
    ["ht", "Nou pa ka chaje pwodwi yo kounye a. Tanpri eseye ankò."],
  ] as const)("shows a localized safe message in %s without exposing the diagnostic code", (locale, message) => {
    const markup = render(locale, new ApiError({
      status: 503,
      code: "api_not_configured",
      correlationId: "safe-ref-1234",
      detail: "Do not show raw backend or infrastructure details.",
    }));

    expect(markup).toContain(message);
    expect(markup).toContain("safe-ref-1234");
    expect(markup).not.toContain("api_not_configured");
    expect(markup).not.toContain("backend");
    expect(markup).not.toContain("infrastructure");
  });
});
