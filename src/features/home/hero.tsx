import { ArrowRight } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { HOME_DISCOVERY_QUERY } from "@/lib/catalog-query";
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

/** A product of the store in the window: its own photograph, name and the price the API states in the chosen currency; the tile is a link to it. */
function ProductWindow({ product, sizes, eager, className }: { product: Product; sizes: string; eager?: boolean; className?: string }) {
  return (
    <Link href={`/products/${product.slug}`} className={`group relative block overflow-hidden bg-brand-800 ${className ?? ""}`}>
      <Image src={product.images[0].src} alt="" fill sizes={sizes} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} className="object-cover transition-transform duration-700 ease-out group-hover:scale-[1.04]" />
      <span aria-hidden className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-ink/70 to-transparent" />
      <span className="absolute inset-x-2 bottom-2 text-white sm:inset-x-4 sm:bottom-4">
        <span className="text-caption block truncate font-semibold underline-offset-2 group-hover:underline sm:text-label">{product.name}</span>
        <MoneyText value={displayPrice(product).price} className="text-caption block sm:text-label" />
      </span>
    </Link>
  );
}

/**
 * The shop window, kept short so the products start on the first screen. A deep-teal sign on the left says what the store is (general merchandise, by the
 * unit or in quantity) and where to start. On the right, the store's own newest products with a photograph and a price in the chosen currency, each a link;
 * while fewer than three exist, four captioned editorial windows stand in (kinds of goods, never a product or a price), so no single trade is claimed.
 * Delivery is mentioned only while the store says it delivers.
 */
export function Hero() {
  const t = useT();
  const currency = useDisplayCurrency();
  const latest = useCatalogPage(HOME_DISCOVERY_QUERY);
  const { deliveryOpen } = usePaymentCapabilities();
  const delivers = deliveryOpen === true;
  const showcase = (latest.result?.products ?? []).map((p) => inCurrency(p, currency)).filter((p): p is Product => p !== null && p.images[0].src !== PLACEHOLDER_IMAGE).slice(0, 3);
  const [first, ...rest] = t("home.hero.title").split(". ");

  return (
    <section aria-labelledby="hero-title" className="container-page pt-3 sm:pt-5">
      <div className="grid overflow-hidden rounded-panel bg-brand-900 lg:min-h-[26rem] lg:grid-cols-2 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="on-deep flex flex-col justify-center gap-7 px-5 py-7 text-white sm:px-10 sm:py-10 lg:px-12">
          <div>
            <p className="enter text-kicker text-ochre-300">{t("home.hero.eyebrow")}</p>
            <h1 id="hero-title" className="enter font-display mt-3 text-balance text-[2.125rem] font-normal leading-[1.04] tracking-[-0.02em] [animation-delay:60ms] sm:text-[2.75rem] xl:text-[3.25rem]">
              {first}{rest.length > 0 && <>. <em className="font-light text-ochre-100">{rest.join(". ")}</em></>}
            </h1>
            <p className="enter text-body mt-4 max-w-md text-pretty text-brand-100 [animation-delay:120ms]">{t(delivers ? "home.hero.descriptionDelivery" : "home.hero.description")}</p>
          </div>
          <div className="enter flex flex-col gap-3 [animation-delay:180ms] sm:flex-row sm:items-center sm:gap-6">
            <ButtonLink href="/products" size="lg" variant="inverse" className="sm:px-8">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
            <Link href="/products?wholesale=1" className="text-label inline-flex min-h-11 items-center justify-center gap-1.5 font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-8 hover:decoration-white">
              {t("home.hero.secondary")}
            </Link>
          </div>
        </div>

        {showcase.length === 3 ? (
          // three real products, the newest leading; on a phone a short strip so the shelves come quickly
          <div className="grid h-44 grid-cols-[3fr_2fr_2fr] gap-px bg-brand-900 sm:h-60 sm:grid-cols-[3fr_2fr] sm:grid-rows-2 lg:h-auto">
            <ProductWindow product={showcase[0]} eager sizes="(min-width:1024px) 34vw, (min-width:640px) 60vw, 43vw" className="sm:row-span-2" />
            <ProductWindow product={showcase[1]} sizes="(min-width:1024px) 22vw, (min-width:640px) 40vw, 29vw" />
            <ProductWindow product={showcase[2]} sizes="(min-width:1024px) 22vw, (min-width:640px) 40vw, 29vw" />
          </div>
        ) : (
          // four departments, one window each, so no single trade is claimed. Captions are decorative.
          <div aria-hidden className="relative grid h-40 grid-cols-[3fr_2fr_2fr] gap-px bg-brand-900 sm:h-52 sm:grid-cols-[3fr_2fr] sm:grid-rows-2 lg:h-auto lg:grid-cols-[5fr_3fr_3fr]">
            <Window name="livingTall" caption={t("home.hero.windows.home")} eager sizes="(min-width:1024px) 26vw, (min-width:640px) 60vw, 43vw" className="sm:row-span-2" />
            <Window name="kitchen" caption={t("home.hero.windows.kitchen")} sizes="(min-width:1024px) 16vw, (min-width:640px) 40vw, 29vw" />
            <Window name="workshop" caption={t("home.hero.windows.tools")} sizes="(min-width:1024px) 16vw, (min-width:640px) 40vw, 29vw" />
            <Window name="supplies" caption={t("home.hero.windows.supplies")} sizes="(min-width:1024px) 16vw, 40vw" className="hidden lg:block lg:row-span-2 lg:col-start-3 lg:row-start-1" />
          </div>
        )}
      </div>
    </section>
  );
}
