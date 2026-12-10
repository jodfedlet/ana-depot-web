import { ArrowDown, ArrowRight, Check } from "lucide-react";
import { ButtonLink } from "@/components/ui/button";
import { MoneyText } from "@/components/ui/price";
import Image from "@/components/ui/smart-image";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { Product } from "@/lib/catalog-types";
import { inCurrency } from "@/lib/catalog/offers";
import { cn } from "@/lib/cn";
import { useDisplayCurrency } from "@/lib/currency/display-currency";
import { displayPrice } from "@/lib/product";
import { HERO_TALL, HERO_WIDE } from "./campaign";

/** With this many photographed products the hero is made of the store's own photographs; below it, of the campaign still life. */
const PHOTOS_FOR_WALL = 3;

/** What the store does, where to start and what happens next. It names no category and no trade: the store sells general merchandise. */
export function Hero() {
  const t = useT();
  const currency = useDisplayCurrency();
  const latest = useCatalogPage(HOME_QUERY);
  const { categories } = useCategories();
  const photographed = (latest.result?.products ?? []).map((p) => inCurrency(p, currency)).filter((p): p is Product => p !== null && p.images[0].src !== PLACEHOLDER_IMAGE);
  // Until the catalog has answered, the frame is reserved but empty: no still life that would be swapped for photographs a moment later.
  const pending = !latest.result && latest.error == null;
  const wall = photographed.length >= PHOTOS_FOR_WALL;
  // "Order online. Collect at the store.": each sentence gets its own line. The text itself is the dictionary's, unchanged.
  const [first, ...rest] = t("home.hero.title").split(". ");

  return (
    <section aria-labelledby="hero-title" className="relative isolate overflow-hidden bg-studio">
      <div className="container-page relative z-10">
        <div className="pt-8 sm:pt-12 lg:flex lg:min-h-[min(38rem,calc(100dvh-14rem))] lg:w-[54%] lg:flex-col lg:justify-center lg:py-16 xl:w-[52%]">
          <p className="enter text-eyebrow text-brand-900">{t("home.hero.eyebrow")}</p>
          <h1 id="hero-title" className="enter text-display mt-3 text-balance text-brand-900 [animation-delay:60ms] lg:mt-4 lg:text-[clamp(3rem,4.4vw,4rem)]">
            {rest.length ? <><span className="inline-block">{first}.</span> <span className="inline-block text-ink">{rest.join(". ")}</span></> : first}
          </h1>
          <p className="enter text-body mt-4 max-w-md text-pretty text-ink [animation-delay:120ms] lg:mt-6 lg:text-lg">{t("home.hero.description")}</p>
          <div className="enter mt-6 flex flex-col gap-1 [animation-delay:180ms] sm:flex-row sm:items-center sm:gap-6 lg:mt-8">
            <ButtonLink href="/products" size="lg" variant="ink">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
            {categories.length > 0 && (
              <a href="#categories" className="text-label inline-flex min-h-11 items-center justify-center gap-1.5 font-semibold text-ink underline decoration-ink/30 decoration-2 underline-offset-8 hover:decoration-ink">
                {t("home.hero.secondary")}<ArrowDown aria-hidden className="size-4" />
              </a>
            )}
          </div>
          <ul aria-label={t("home.points.label")} className="enter text-label mt-6 flex flex-col gap-1.5 border-t border-ink/15 pt-4 font-medium [animation-delay:240ms] sm:flex-row sm:flex-wrap sm:gap-x-5 lg:mt-10">
            {(["noPayment", "noAccount", "pickup"] as const).map((point) => (
              <li key={point} className="flex items-center gap-1.5"><Check aria-hidden className="size-4 shrink-0 text-brand-700" />{t(`home.points.${point}`)}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className={cn("relative mt-6 lg:absolute lg:inset-y-0 lg:right-0 lg:mt-0", wall ? "lg:w-[46%]" : "lg:w-[54%]")}>
        {pending ? <div aria-hidden className="aspect-[4/3] w-full lg:aspect-auto lg:h-full" />
          : wall ? <PhotoWall products={photographed.slice(0, 3)} />
          : <StillLife product={photographed[0]} />}
      </div>
    </section>
  );
}

/** The rendered composition, fading into the page; one of the store's own photographed products is tagged over it when there is one. */
function StillLife({ product }: { product?: Product }) {
  const t = useT();
  return (
    <div className="relative h-full">
      <picture className="enter-settle block h-full [mask-image:linear-gradient(to_bottom,transparent,black_18%)] lg:[mask-image:linear-gradient(to_right,transparent,black_24%)]">
        <source media="(min-width: 64rem)" srcSet={HERO_TALL.srcSet} sizes="54vw" width={HERO_TALL.width} height={HERO_TALL.height} />
        <img src={HERO_WIDE.src} srcSet={HERO_WIDE.srcSet} sizes="100vw" width={HERO_WIDE.width} height={HERO_WIDE.height} alt={t("home.hero.imageAlt")} fetchPriority="high" decoding="async" className="aspect-[4/3] w-full object-cover object-[50%_70%] lg:aspect-auto lg:h-full" />
      </picture>
      {product && (
        <Link href={`/products/${product.slug}`} className="enter group absolute bottom-14 right-4 flex max-w-[17rem] items-center gap-3 rounded-card bg-surface p-2 pr-4 shadow-float [animation-delay:320ms] lg:right-8">
          <span className="relative block size-16 shrink-0 overflow-hidden rounded-control bg-sand-50">
            <Image src={product.images[0].src} alt="" fill sizes="64px" loading="eager" className="object-cover" />
          </span>
          <span className="min-w-0">
            <span className="text-label block truncate underline-offset-2 group-hover:underline">{product.name}</span>
            <MoneyText value={displayPrice(product).price} className="text-label" />
          </span>
        </Link>
      )}
    </div>
  );
}

/** Three photographs from the catalog, edge to edge: one tall, two stacked beside it, each with the name and price the API states. */
function PhotoWall({ products }: { products: Product[] }) {
  const t = useT();
  return (
    <div className="h-full px-4 pb-12 sm:px-6 lg:p-0">
      <p className="sr-only">{t("nav.newArrivals")}</p>
      <ul className="grid h-full grid-cols-2 grid-rows-2 gap-1.5 lg:gap-1">
        {products.map((p, i) => (
          <li key={p.id} className={cn("relative min-h-36 bg-surface sm:min-h-56 lg:min-h-0", i === 0 && "row-span-2")}>
            <Link href={`/products/${p.slug}`} className="group absolute inset-0 block overflow-hidden">
              <Image src={p.images[0].src} alt={p.images[0].alt} fill sizes={i === 0 ? "(min-width:1024px) 23vw, 50vw" : "(min-width:1024px) 23vw, 50vw"} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} className="object-cover transition-transform duration-700 group-hover:scale-[1.04]" />
              <span className="absolute bottom-0 left-0 max-w-[92%] rounded-tr-card bg-surface py-2 pl-3 pr-4">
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
