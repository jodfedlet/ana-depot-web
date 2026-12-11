import { CreditCard, HandCoins } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { useT } from "@/i18n/provider";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { byPaymentTiming } from "@/lib/payments/methods";
import { EditorialPhoto } from "./editorial-photo";
import { Reveal } from "./reveal";

/**
 * Choose, pay your way, receive. Both ways of paying are shown side by side, each only while the store offers it; delivery only while the store says it delivers.
 * No method is named here: the checkout lists the ones the server offers.
 */
export function HowShopping() {
  const t = useT();
  const { deliveryOpen, methods } = usePaymentCapabilities();
  const delivers = deliveryOpen === true;
  const timings = byPaymentTiming(methods ?? []).map((g) => g.timing);
  const step = "grid grid-cols-[3rem_1fr] gap-x-4 border-t border-line-strong py-6 sm:grid-cols-[4rem_1fr]";
  const numeral = "font-display text-4xl font-light italic leading-none text-accent-600 sm:text-5xl";
  return (
    <section aria-labelledby="steps-title" className="mt-20 bg-sand-50 sm:mt-28">
      <Reveal className="container-page grid gap-10 py-14 sm:py-20 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-20">
        <div className="lg:sticky lg:top-36 lg:self-start">
          <p className="text-kicker text-accent-700">{t("home.how.kicker")}</p>
          <h2 id="steps-title" className="text-h1 mt-3 text-balance">{t("home.how.title")}</h2>
          <div aria-hidden className="relative mt-7 aspect-[3/2] overflow-hidden rounded-card bg-sand-100"><EditorialPhoto name="preparing" sizes="(min-width:1024px) 40vw, 100vw" /></div>
        </div>
        <div>
          <ol aria-label={t("home.strip.label")}>
            <li className={step}>
              <span aria-hidden className={numeral}>1</span>
              <div>
                <h3 className="text-h3">{t("home.strip.chooseTitle")}</h3>
                <p className="text-body mt-1.5 text-ink-soft">{t("home.strip.chooseText")}</p>
              </div>
            </li>
            <li className={step}>
              <span aria-hidden className={numeral}>2</span>
              <div>
                <h3 className="text-h3">{t("home.how.payTitle")}</h3>
                {timings.length === 0 ? <p className="text-body mt-1.5 text-ink-soft">{t("payNotice.generic")}</p> : (
                  <ul className="mt-3 grid gap-3 sm:grid-cols-2">
                    {timings.map((timing) => {
                      const Icon = timing === "online" ? CreditCard : HandCoins;
                      return (
                        <li key={timing} data-testid={`home-pay-${timing}`} className="rounded-card bg-surface p-4">
                          <Icon aria-hidden className="size-5 text-brand-700" />
                          <p className="text-label mt-2 font-semibold">{t(`home.how.${timing}Title`)}</p>
                          <p className="text-label mt-1 font-normal text-ink-soft">{t(`home.how.${timing}Text`)}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </li>
            <li className={`${step} border-b`}>
              <span aria-hidden className={numeral}>3</span>
              <div>
                <h3 className="text-h3">{t(delivers ? "home.strip.receiveTitle" : "home.strip.collectTitle")}</h3>
                <p className="text-body mt-1.5 text-ink-soft">{t(delivers ? "home.strip.receiveText" : "home.strip.collectText")}</p>
              </div>
            </li>
          </ol>
          <ButtonLink href="/info/how-it-works" variant="outline" className="mt-6">{t("announcement.link")}</ButtonLink>
        </div>
      </Reveal>
    </section>
  );
}
