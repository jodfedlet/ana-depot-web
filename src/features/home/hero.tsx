import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { OrderingClosedNotice } from "@/features/reservations/ordering";
import { useT } from "@/i18n/provider";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import { cn } from "@/lib/cn";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { displayPrice } from "@/lib/product";
import { Steps } from "./steps";

/** With this many photographed products the hero is made of the store's own photographs; below it, of the order slip. */
const PHOTOS_FOR_WALL = 3;

/** What the store does, where to start and what happens next. It names no category and no trade: the store sells general merchandise. */
export function Hero() {
  const t = useT();
  const currency = useDisplayCurrency();
  const latest = useCatalogPage(HOME_QUERY);
  const { categories } = useCategories();
  const delivers = usePaymentCapabilities().deliveryOpen === true; // delivery is announced only while the store says it delivers
  const photographed = (latest.result?.products ?? []).map((p) => inCurrency(p, currency)).filter((p): p is Product => p !== null && p.images[0].src !== PLACEHOLDER_IMAGE);
  const wall = photographed.length >= PHOTOS_FOR_WALL;
  // Each sentence of the headline gets its own line. The text itself is the dictionary's, unchanged.
  const [first, ...rest] = t(delivers ? "home.hero.titleDelivery" : "home.hero.title").split(". ");

  return (
    <>
      <section aria-labelledby="hero-title" className="on-deep relative isolate overflow-hidden bg-brand-900 text-white">
        <div className={cn("container-page grid items-center gap-10 py-10 sm:py-14", wall ? "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:py-14" : "lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-20 lg:py-16")}>
          <div className="min-w-0">
            <p className="enter text-eyebrow text-brand-200">{t("home.hero.eyebrow")}</p>
            <h1 id="hero-title" className="enter text-display mt-3 text-balance text-white [animation-delay:60ms] lg:text-[clamp(3rem,4.6vw,4.25rem)]">
              {rest.length ? <><span className="inline-block">{first}.</span> <span className="inline-block text-ochre-300">{rest.join(". ")}</span></> : first}
            </h1>
            <p className="enter text-body mt-4 max-w-md text-pretty text-brand-100 [animation-delay:120ms] lg:mt-6 lg:text-lg">{t(delivers ? "home.hero.descriptionDelivery" : "home.hero.description")}</p>
            <div className="enter mt-6 flex flex-col gap-1 [animation-delay:180ms] sm:flex-row sm:items-center sm:gap-6 lg:mt-8">
              <ButtonLink href="/products" size="lg" variant="inverse">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
              {categories.length > 1 && (
                <a href="#categories" className="text-label inline-flex min-h-11 items-center justify-center gap-1.5 font-semibold text-white underline decoration-white/40 decoration-2 underline-offset-8 hover:decoration-white">
                  {t("home.hero.secondary")}<ArrowDown aria-hidden className="size-4" />
                </a>
              )}
            </div>
            <ul aria-label={t("home.points.label")} className="enter text-label mt-8 flex flex-col gap-1.5 border-t border-white/20 pt-4 font-medium text-brand-100 [animation-delay:240ms] sm:flex-row sm:flex-wrap sm:gap-x-5">
              {([delivers ? "delivery" : "pickup", "noAccount", "wholesale"] as const).map((point) => (
                <li key={point} className="flex items-center gap-1.5"><Check aria-hidden className="size-4 shrink-0 text-ochre-300" />{t(`home.points.${point}`)}</li>
              ))}
            </ul>
          </div>
          <div className="enter min-w-0 [animation-delay:200ms]">{wall ? <PhotoWall products={photographed.slice(0, 3)} /> : <Steps layout="slip" />}</div>
        </div>
      </section>
      {wall && <Steps layout="strip" />}
      <div className="container-page"><OrderingClosedNotice className="mt-6" /></div>
    </>
  );
}

/** Three photographs from the catalog: one tall, two stacked beside it, each with the name and price the API states. */
function PhotoWall({ products }: { products: Product[] }) {
  const t = useT();
  return (
    <div>
      <p className="sr-only">{t("nav.newArrivals")}</p>
      <ul className="grid aspect-square grid-cols-2 grid-rows-2 gap-2 sm:aspect-[5/4]">
        {products.map((p, i) => (
          <li key={p.id} className={cn("relative overflow-hidden rounded-card bg-surface", i === 0 && "row-span-2")}>
            <Link href={`/products/${p.slug}`} className="group absolute inset-0 block">
              <Image src={p.images[0].src} alt={p.images[0].alt} fill sizes="(min-width:1024px) 25vw, 50vw" loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              <span className="absolute bottom-0 left-0 max-w-[92%] rounded-tr-card bg-surface py-2 pl-3 pr-4 text-ink">
                <span className="text-label block truncate underline-offset-2 group-hover:underline">{p.name}</span>
                <MoneyText value={displayPrice(p).price} className="text-label" />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
