// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fr } from "@/i18n/messages/fr";
import { I18nProvider } from "@/i18n/provider";
import { formatMoney } from "@/lib/money";
import { CurrencyFigures } from "./common";

/**
 * Per-currency figures (customer summary, dashboard): each currency on its own row, never summed or converted. The browser suite (e2e/admin/run.mjs, section G)
 * can no longer show a two-currency customer: one order has one currency (be01961/327b2d5) and every guest order is its own customer record, so the
 * two-currency case is covered here.
 */
const show = (values: Record<string, string> | undefined) =>
  render(
    <I18nProvider locale="fr" messages={fr as never}>
      <CurrencyFigures values={values} />
    </I18nProvider>,
  );
const rows = (c: HTMLElement) => [...c.querySelectorAll("dl > div")].map((d) => [d.querySelector("dt")!.textContent, d.querySelector("dd")!.textContent]);

describe("CurrencyFigures", () => {
  it("shows HTG and USD separately, each in its own currency, with no combined figure", () => {
    const { container } = show({ HTG: "4800.00", USD: "10.50" });
    expect(rows(container)).toEqual([
      ["HTG", formatMoney({ amount: 480000, currency: "HTG" }, "fr")],
      ["USD", formatMoney({ amount: 1050, currency: "USD" }, "fr")],
    ]);
    // a sum in either currency would be 4810.50
    expect(container.textContent).not.toMatch(/4\s?810[,.]50/);
  });

  it("a currency without data shows a dash, not zero and not the other currency's value", () => {
    const { container } = show({ HTG: "4800.00" });
    expect(rows(container)).toEqual([
      ["HTG", formatMoney({ amount: 480000, currency: "HTG" }, "fr")],
      ["USD", "—"],
    ]);
  });
});
