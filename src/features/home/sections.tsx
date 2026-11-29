"use client";

import { ArrowRight, Check, Clock, MapPin, PackageSearch, Percent, Phone, ShoppingBag, Store, Wallet } from "lucide-react";
import type { ReactNode } from "react";
import Image from "@/components/ui/smart-image";
import { ButtonLink } from "@/components/ui/button";
import { ApiErrorState } from "@/components/ui/api-error";
import { ProductGrid } from "@/features/catalog/product-card";
import { Link } from "@/i18n/link";
import { useT } from "@/i18n/provider";
import { useCardOffered } from "@/lib/api/payment-capabilities";
import { type CatalogInitial, useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { CatalogQuery, Category } from "@/lib/catalog-types";
import { EmptyState, Skeleton } from "@/components/ui/states";

/** The headline is one translated string; its sentences are stacked on their own lines (the last one in the brand colour) without splitting the text for screen readers or crawlers. */
const sentences = (text: string) => text.split(/(?<=[.!?])\s+/).filter(Boolean);

/** The wholesale collection: the API's own `wholesale` filter, newest first (no "featured" flag exists, nothing is ranked in the browser). */
const WHOLESALE_QUERY: CatalogQuery = { wholesaleOnly: true, sort: "newest", pageSize: 4 };

/** The illustration used while the catalog has too few photographed products to fill the showcase (sample artwork, to be replaced by store photography). */
export function HeroArt() {
  const t = useT();
  return (
    <div className="relative -mx-4 aspect-[6/5] sm:mx-0 md:aspect-auto md:h-full md:min-h-[26rem] lg:min-h-[32rem]">
      <Image src="/sample/hero.svg" alt={t("home.hero.imageAlt")} fill sizes="(min-width:1024px) 50vw, (min-width:768px) 48vw, 100vw" loading="eager" fetchPriority="high" className="object-cover object-bottom md:object-contain" />
    </div>
  );
}

/** `showcase`: the newest products' own photographs, rendered on the server (see the home page); the illustration is only the fallback. */
export function Hero({ showcase }: { showcase?: ReactNode }) {
  const t = useT();
  const lines = sentences(t("home.hero.title"));
  const points = [t("home.points.noPayment"), t("home.points.noAccount"), t("home.points.pickup")];
  return (
    <section aria-labelledby="hero-title" className="border-b border-line bg-sand-100">
      <div className="container-page grid items-center gap-8 py-9 sm:py-12 md:grid-cols-[1fr_1fr] md:gap-10 lg:py-14">
        <div>
          <p className="text-eyebrow text-brand-700">{t("home.hero.eyebrow")}</p>
          <h1 id="hero-title" className="text-display mt-4 md:max-lg:text-[2.5rem]">
            {lines.map((line, i) => <span key={i} className={i === lines.length - 1 && lines.length > 1 ? "block text-brand-700" : "block"}>{line}{i < lines.length - 1 ? " " : ""}</span>)}
          </h1>
          <p className="text-body mt-5 max-w-[32rem] text-pretty text-ink-soft sm:text-lg sm:leading-8">{t("home.hero.description")}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row md:flex-col lg:flex-row">
            <ButtonLink href="/products" size="lg" className="w-full sm:w-auto sm:px-7 md:w-full lg:w-auto">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
            <ButtonLink href="/#categories" size="lg" variant="outline" className="w-full sm:w-auto md:w-full lg:w-auto">{t("home.hero.secondary")}</ButtonLink>
          </div>
          <ul aria-label={t("home.points.label")} className="mt-7 grid gap-2 border-t border-line-strong/60 pt-5 sm:grid-cols-3 sm:gap-4">
            {points.map((p) => (
              <li key={p} className="text-label flex items-start gap-2 text-ink">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-brand-700" strokeWidth={2.5} />{p}
              </li>
            ))}
          </ul>
        </div>
        {showcase ?? <HeroArt />}
      </div>
    </section>
  );
}

/** "How it works": the reservation model as four numbered steps (wording shared with the footer promise; payment wording follows the backend's capabilities). */
export function Benefits() {
  const t = useT();
  const cardOffered = useCardOffered();
  const items = [
    { icon: ShoppingBag, title: t("home.benefits.reserveTitle"), text: t("home.benefits.reserveText") },
    { icon: Percent, title: t("home.benefits.wholesaleTitle"), text: t("home.benefits.wholesaleText") },
    { icon: Wallet, title: t(cardOffered ? "home.benefits.payTitleBoth" : "home.benefits.payTitle"), text: t(cardOffered ? "home.benefits.payTextBoth" : "home.benefits.payText") },
    { icon: PackageSearch, title: t("home.benefits.trackTitle"), text: t("home.benefits.trackText") },
  ];
  return (
    <section aria-labelledby="steps-title" className="border-b border-line bg-surface">
      <div className="container-page py-10 sm:py-14">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-eyebrow text-brand-700">{t("home.steps.eyebrow")}</p>
            <h2 id="steps-title" className="text-h2 mt-2">{t("home.steps.title")}</h2>
          </div>
          <Link href="/info/how-it-works" className="text-label inline-flex min-h-11 items-center gap-1.5 font-semibold text-brand-700 underline-offset-4 hover:underline">
            {t("announcement.link")}<ArrowRight aria-hidden className="size-4" />
          </Link>
        </div>
        <ol aria-label={t("home.benefits.label")} className="mt-7 grid gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5">
          {items.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="flex gap-4 border-line sm:flex-col sm:gap-3 lg:border-l lg:pl-5 lg:first:border-l-0 lg:first:pl-0">
              <span className="text-label flex shrink-0 items-center gap-2 font-semibold text-brand-700">
                <Icon aria-hidden className="size-5" strokeWidth={1.8} /><span className="sr-only sm:not-sr-only">{i + 1}.</span>
              </span>
              <div>
                <p className="text-h3">{title}</p>
                <p className="text-label mt-1 font-normal text-ink-soft">{text}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function SectionHeading({ id, title, description, link, eyebrow }: { id?: string; title: string; description?: string; eyebrow?: string; link?: { label: string; href: string } }) {
  return (
    <div className="mb-6 flex items-end justify-between gap-4 sm:mb-8">
      <div className="min-w-0">
        {eyebrow && <p className="text-eyebrow mb-2 text-brand-700">{eyebrow}</p>}
        <h2 id={id} className="text-h2">{title}</h2>
        {description && <p className="text-body mt-1.5 text-ink-soft">{description}</p>}
      </div>
      {link && (
        <Link href={link.href} className="text-label group inline-flex min-h-11 shrink-0 items-center gap-1.5 font-semibold text-brand-700 underline-offset-4 hover:underline">
          {link.label}<ArrowRight aria-hidden className="size-4 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}

export function CategoryGrid({ categories }: { categories: Category[] }) {
  return (
    <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-6">
      {categories.map((c) => (
        <li key={c.slug}>
          <Link href={`/products?category=${c.slug}`} className="group flex h-full flex-col overflow-hidden rounded-card border border-line bg-surface transition-colors hover:border-brand-600">
            <div className="relative aspect-[4/3] overflow-hidden bg-sand-100">
              <Image src={c.image.src} alt={c.image.alt} fill sizes="(min-width:1024px) 16vw, (min-width:640px) 33vw, 50vw" className="object-cover" />
            </div>
            <div className="flex flex-1 items-start justify-between gap-2 p-3 sm:p-3.5">
              <div className="min-w-0">
                <h3 className="text-h3 underline-offset-2 group-hover:underline">{c.name}</h3>
                {c.description && <p className="text-caption mt-0.5 line-clamp-2 text-ink-soft">{c.description}</p>}
              </div>
              <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-ink-muted transition-[color,transform] group-hover:translate-x-0.5 group-hover:text-brand-700" />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Pickup model + the store's LIVE pickup location (from the API). Without a configured location it says the details are coming; nothing is invented. */
export function PickupSection() {
  const t = useT();
  const { view } = usePickupView();
  const loc = view?.status === "available" ? view.location : null;
  return (
    <section aria-labelledby="pickup-home-title" className="container-page">
      <div className="grid overflow-hidden rounded-panel bg-brand-800 text-white md:grid-cols-[1.2fr_1fr]">
        <div className="p-7 sm:p-10 lg:p-12">
          <p className="text-eyebrow text-brand-200">{t("home.pickup.eyebrow")}</p>
          <h2 id="pickup-home-title" className="text-h1 mt-3 text-white">{t("home.pickup.title")}</h2>
          <p className="text-body mt-3 max-w-lg text-brand-100">{t("home.pickup.text")}</p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/reservations" size="lg" variant="inverse"><PackageSearch aria-hidden className="size-5" />{t("nav.trackReservation")}</ButtonLink>
            <ButtonLink href="/info/how-it-works" size="lg" variant="inverseGhost">{t("announcement.link")}</ButtonLink>
          </div>
        </div>
        <div className="border-t border-white/10 bg-brand-900/40 p-7 sm:p-10 md:border-l md:border-t-0 lg:p-12">
          {loc ? (
            <address className="text-label space-y-3.5 font-normal not-italic text-brand-100">
              <p className="font-display text-xl text-white">{loc.storeName}</p>
              <p className="flex gap-3"><MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" />{loc.addressLine}, {loc.city}</p>
              <p className="flex gap-3"><Phone aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" /><a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="underline-offset-4 hover:text-white hover:underline">{loc.phone}</a></p>
              <p className="flex gap-3"><Clock aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" /><Link href="/info/pickup" className="font-semibold text-white underline underline-offset-4">{t("footer.hours")}</Link></p>
            </address>
          ) : (
            <div className="flex h-full items-center gap-3 text-brand-100">
              <Store aria-hidden className="size-6 shrink-0 text-brand-200" />
              <p className="text-label font-normal">{t("home.pickup.pending")}</p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Buying in quantity: the explanation and the products the API marks as having quantity pricing, in ONE section. Hidden when there are none or when the call fails (the main list above already reports API problems). */
function WholesaleCollection() {
  const t = useT();
  const page = useCatalogPage(WHOLESALE_QUERY);
  const products = page.result?.products ?? [];
  if (!products.length) return null;
  return (
    <section aria-labelledby="wholesale-title" className="mt-16 border-y border-line bg-sand-50 py-12 sm:mt-24 sm:py-16">
      <div className="container-page">
        <SectionHeading id="wholesale-title" eyebrow={t("home.promo.eyebrow")} title={t("home.promo.title")} description={t("home.promo.description")} link={{ label: t("home.promo.cta"), href: "/products?wholesale=1" }} />
        <ProductGrid products={products} />
      </div>
    </section>
  );
}

/** Home merchandising from the API: the active categories, the latest published products (the API's `newest` order; no "featured" flag exists) and the wholesale collection. */
export function HomeCatalogSections({ initial }: { initial?: CatalogInitial }) {
  const t = useT();
  const cats = useCategories(initial?.categories);
  const latest = useCatalogPage(HOME_QUERY, initial);
  const loading = (cats.loading && !cats.categories.length) || (latest.loading && !latest.result);
  if (loading) return <div className="container-page mt-14" role="status" aria-label={t("common.loading")}><Skeleton className="h-8 w-56" /><div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="aspect-[4/3]" />)}</div></div>;
  if (cats.error != null && !cats.categories.length) return <div className="container-page mt-14"><ApiErrorState error={cats.error} onRetry={cats.reload} /></div>;
  const products = latest.result?.products ?? [];
  if (!cats.categories.length && !products.length) {
    return (
      <>
        <div className="container-page mt-14"><EmptyState icon={<PackageSearch aria-hidden />} title={t("home.emptyTitle")} description={t("home.emptyText")} /></div>
        <div className="mt-16 sm:mt-24"><PickupSection /></div>
      </>
    );
  }
  return (
    <>
      {cats.categories.length > 0 && (
        <section id="categories" aria-labelledby="categories-title" className="container-page mt-14 scroll-mt-28 sm:mt-20">
          <SectionHeading id="categories-title" title={t("home.categories")} description={t("home.categoriesText")} link={{ label: t("home.allProducts"), href: "/products" }} />
          <CategoryGrid categories={cats.categories} />
        </section>
      )}
      {products.length > 0 && (
        <section aria-labelledby="featured-title" className="container-page mt-16 sm:mt-24">
          <SectionHeading id="featured-title" eyebrow={t("nav.newArrivals")} title={t("home.featured")} description={t("home.featuredText")} link={{ label: t("home.viewAll"), href: "/products?sort=newest" }} />
          <ProductGrid products={products} />
        </section>
      )}
      <WholesaleCollection />
      <div className="mt-16 sm:mt-24"><PickupSection /></div>
    </>
  );
}

export { Store };
