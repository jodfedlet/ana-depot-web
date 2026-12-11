import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { displayPrice } from "@/lib/product";
import { EditorialPhoto } from "./editorial-photo";
import type { EDITORIAL } from "./editorial";

/** A captioned window of the shop: the caption names a kind of goods, never a product or a price (those come from the API). */
function Window({ name, caption, sizes, eager, className }: { name: keyof typeof EDITORIAL; caption: string; sizes: string; eager?: boolean; className?: string }) {
  return (
    <div className={`relative overflow-hidden bg-brand-800 ${className ?? ""}`}>
      <EditorialPhoto name={name} sizes={sizes} eager={eager} className="transition-transform duration-[1.2s] ease-out hover:scale-[1.03]" />
      {/* the one gradient of the system: the dark foot that carries the caption */}
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-ink/60 to-transparent" />
      <span aria-hidden className="text-kicker absolute bottom-3 left-3 text-white sm:bottom-4 sm:left-4">{caption}</span>
    </div>
  );
}

/**
 * The shop window. A deep-teal sign on the left says what the store is (general merchandise, by the unit or in quantity) and where to start; the right is a
 * window onto four departments — home, kitchen, the workshop, plumbing and renovation — so no single trade is claimed. A real product of the store, with the price
 * the API states, sits on the glass. Delivery is mentioned only while the store says it delivers.
 */
export function Hero() {
  const t = useT();
  const currency = useDisplayCurrency();
  const latest = useCatalogPage(HOME_QUERY);
  const { deliveryOpen } = usePaymentCapabilities();
  const delivers = deliveryOpen === true;
  const featured = (latest.result?.products ?? []).map((p) => inCurrency(p, currency)).find((p): p is Product => p !== null && p.images[0].src !== PLACEHOLDER_IMAGE);
  const [first, ...rest] = t("home.hero.title").split(". ");

  return (
    <>
      <section aria-labelledby="hero-title" className="container-page pt-3 sm:pt-5">
        <div className="grid overflow-hidden rounded-panel bg-brand-900 lg:min-h-[31rem] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div className="on-deep flex flex-col justify-between gap-8 px-6 py-8 text-white sm:px-10 sm:py-12 lg:px-12 xl:px-14">
            <div>
              <p className="enter text-kicker text-ochre-300">{t("home.hero.eyebrow")}</p>
              <h1 id="hero-title" className="enter font-display mt-4 text-balance text-[2.5rem] font-normal leading-[1.02] tracking-[-0.02em] [animation-delay:60ms] sm:text-[3.25rem] xl:text-[3.75rem]">
                {first}{rest.length > 0 && <>. <em className="font-light text-ochre-100">{rest.join(". ")}</em></>}
              </h1>
              <p className="enter text-body mt-5 max-w-md text-pretty text-brand-100 [animation-delay:120ms]">{t(delivers ? "home.hero.descriptionDelivery" : "home.hero.description")}</p>
            </div>
            <div className="enter [animation-delay:180ms]">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-6">
              <ButtonLink href="/products" size="lg" variant="inverse" className="sm:px-8">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
              <Link href="/products?wholesale=1" className="text-label inline-flex min-h-11 items-center justify-center gap-1.5 font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-8 hover:decoration-white">
                {t("home.hero.secondary")}
              </Link>
            </div>
            {featured && (
              // A real product of the store, with the price the API states
              <Link href={`/products/${featured.slug}`} className="group mt-8 flex items-center gap-3 border-t border-white/15 pt-5">
                <span className="relative block size-14 shrink-0 overflow-hidden rounded-control bg-brand-800"><Image src={featured.images[0].src} alt="" fill sizes="56px" className="object-cover" /></span>
                <span className="min-w-0 flex-1">
                  <span className="text-kicker block text-ochre-300">{t("nav.newArrivals")}</span>
                  <span className="text-label block truncate text-white underline-offset-2 group-hover:underline">{featured.name}</span>
                  <MoneyText value={displayPrice(featured).price} className="text-label text-brand-100" />
                </span>
                <ArrowRight aria-hidden className="size-4 shrink-0 text-white transition-transform group-hover:translate-x-0.5" />
              </Link>
            )}
            </div>
          </div>

          {/* four departments, one window each — the home, the kitchen, the workshop, plumbing and renovation — so no single trade is claimed. Captions are
              decorative (the departments are listed, with links, right below). On a phone the windows are a short strip so the products come quickly. */}
          <div aria-hidden className="relative grid h-44 grid-cols-[3fr_2fr_2fr] gap-px bg-brand-900 sm:h-80 sm:grid-cols-[3fr_2fr] sm:grid-rows-2 lg:h-auto lg:grid-cols-[5fr_3fr_3fr]">
            <Window name="livingTall" caption={t("home.hero.windows.home")} eager sizes="(min-width:1024px) 26vw, (min-width:640px) 60vw, 43vw" className="sm:row-span-2" />
            <Window name="kitchen" caption={t("home.hero.windows.kitchen")} sizes="(min-width:1024px) 16vw, (min-width:640px) 40vw, 29vw" />
            <Window name="workshop" caption={t("home.hero.windows.tools")} sizes="(min-width:1024px) 16vw, (min-width:640px) 40vw, 29vw" />
            <Window name="supplies" caption={t("home.hero.windows.supplies")} sizes="(min-width:1024px) 16vw, 40vw" className="hidden lg:block lg:row-span-2 lg:col-start-3 lg:row-start-1" />
          </div>
        </div>
      </section>
    </>
  );
}
