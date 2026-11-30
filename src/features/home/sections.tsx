"use client";

import { ArrowRight, Clock, MapPin, PackageSearch, Phone, Store } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { PLACEHOLDER_IMAGE } from "@/lib/api/map-catalog";
import { ButtonLink } from "@/components/ui/button";
import { ApiErrorState } from "@/components/ui/api-error";
import { ProductGrid } from "@/features/catalog/product-card";
import { Link } from "@/i18n/link";
import { useLText, useT } from "@/i18n/provider";
import { useCardOffered } from "@/lib/api/payment-capabilities";
import { type CatalogInitial, useCatalogPage, useCategories } from "@/lib/api/catalog-hooks";
import { usePickupView } from "@/lib/api/pickup-hooks";
import { HOME_QUERY } from "@/lib/catalog-query";
import type { CatalogQuery, Category, Product } from "@/lib/catalog-types";
import { EmptyState, Skeleton } from "@/components/ui/states";

/** The wholesale collection: the API's own `wholesale` filter, newest first (no "featured" flag exists, nothing is ranked in the browser). */
const WHOLESALE_QUERY: CatalogQuery = { wholesaleOnly: true, sort: "newest", pageSize: 4 };

/** Typographic hero: one headline, one factual line, one action. */
export function Hero() {
  const t = useT();
  return (
    <section aria-labelledby="hero-title" className="border-b border-line bg-canvas">
      <div className="container-page max-w-3xl py-10 sm:py-14">
        <h1 id="hero-title" className="text-display text-balance">{t("home.hero.title")}</h1>
        <p className="text-body mt-4 max-w-xl text-pretty text-ink-soft">{t("home.hero.description")}</p>
        <div className="mt-7">
          <ButtonLink href="/products" size="lg">{t("home.hero.primary")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
        </div>
      </div>
    </section>
  );
}

/** Reserve, the store confirms, then pay and pick up. Wholesale stays with the products that have tiers. */
export function StepsStrip() {
  const t = useT();
  const cardOffered = useCardOffered();
  const items = [
    { title: t("home.strip.reserveTitle"), text: t("home.strip.reserveText") },
    { title: t("home.strip.confirmTitle"), text: t("home.strip.confirmText") },
    { title: t("home.strip.payTitle"), text: t(cardOffered ? "home.strip.payTextCard" : "home.strip.payText") },
  ];
  return (
    <section aria-labelledby="steps-title" className="border-b border-line bg-surface">
      <div className="container-page py-8 sm:py-10">
        <h2 id="steps-title" className="sr-only">{t("home.strip.label")}</h2>
        <ol aria-label={t("home.strip.label")} className="grid gap-6 sm:grid-cols-3">
          {items.map(({ title, text }, i) => (
            <li key={title}>
              <p className="text-label font-semibold text-brand-700">{i + 1}. {title}</p>
              <p className="text-label mt-1 font-normal text-ink-soft">{text}</p>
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
              {c.image.src === PLACEHOLDER_IMAGE ? (
                <p className="grid h-full place-items-center px-3 text-center font-display text-lg text-brand-800">{c.name}</p>
              ) : (
                <Image src={c.image.src} alt={c.image.alt} fill sizes="(min-width:1024px) 16vw, (min-width:640px) 33vw, 50vw" className="object-cover" />
              )}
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

/** Pickup facts from the API. An incomplete address is said plainly. Default hours are labeled as a proposal. Nothing is invented. */
export function PickupSection() {
  const t = useT();
  const lt = useLText();
  const pickup = usePickupView();
  const { view } = pickup;
  const loc = view?.location;
  const hours = (loc?.schedule ?? []).filter((d) => d.open && d.from && d.to);
  const address = loc && loc.addressLine && loc.city ? `${loc.addressLine}, ${loc.city}` : "";
  return (
    <section aria-labelledby="pickup-home-title" className="container-page">
      <div className="grid overflow-hidden rounded-panel bg-brand-800 text-white md:grid-cols-[1.2fr_1fr]">
        <div className="p-7 sm:p-10 lg:p-12">
          <p className="text-eyebrow text-brand-200">{t("home.pickup.eyebrow")}</p>
          <h2 id="pickup-home-title" className="text-h1 mt-3 text-white">{t("home.pickup.title")}</h2>
          <p className="text-body mt-3 max-w-lg text-brand-100">{t("home.pickup.text")}</p>
          {view?.status === "disabled" && <p className="text-label mt-4 font-semibold text-white">{lt(view.message) || t("home.pickup.reservationsPaused")}</p>}
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <ButtonLink href="/reservations" size="lg" variant="inverse"><PackageSearch aria-hidden className="size-5" />{t("nav.trackReservation")}</ButtonLink>
            <ButtonLink href="/info/how-it-works" size="lg" variant="inverseGhost">{t("announcement.link")}</ButtonLink>
          </div>
        </div>
        <div className="border-t border-white/10 bg-brand-900/40 p-7 sm:p-10 md:border-l md:border-t-0 lg:p-12">
          {loc ? (
            <address className="text-label space-y-3.5 font-normal not-italic text-brand-100">
              {loc.storeName && <p className="font-display text-xl text-white">{loc.storeName}</p>}
              <p className="flex gap-3"><MapPin aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" />{address || t("home.pickup.addressMissing")}</p>
              {loc.phone && <p className="flex gap-3"><Phone aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" /><a href={`tel:${loc.phone.replace(/\s/g, "")}`} className="underline-offset-4 hover:text-white hover:underline">{loc.phone}</a></p>}
              {hours.length > 0 && (
                <div className="flex gap-3">
                  <Clock aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" />
                  <div>
                    <p className="font-semibold text-white">{t("home.pickup.hoursTitle")}</p>
                    <ul className="mt-1 space-y-0.5">
                      {hours.map((d) => <li key={d.day}>{t(`pickup.days.${d.day}`)} · {d.from}–{d.to}</li>)}
                    </ul>
                    {view?.status !== "disabled" && view?.openingHoursAreDefault && <p className="text-caption mt-2 text-brand-200">{t("home.pickup.hoursDefault")}</p>}
                  </div>
                </div>
              )}
            </address>
          ) : pickup.loading ? (
            <div className="flex h-full items-center" role="status" aria-label={t("common.loading")}><Skeleton className="h-24 w-full bg-white/10" /></div>
          ) : pickup.error != null ? (
            <div role="status" className="flex h-full flex-col justify-center gap-3 text-brand-100">
              <p className="text-label flex items-start gap-3 font-normal"><Store aria-hidden className="mt-0.5 size-5 shrink-0 text-brand-200" />{t("home.pickup.unavailable")}</p>
              <button type="button" onClick={pickup.reload} className="text-label min-h-11 self-start font-semibold text-white underline underline-offset-4">{t("dataState.retry")}</button>
            </div>
          ) : (
            <div className="flex h-full items-center gap-3 text-brand-100">
              <Store aria-hidden className="size-6 shrink-0 text-brand-200" />
              <p className="text-label font-normal">{view?.status === "disabled" ? t("home.pickup.reservationsPaused") : t("home.pickup.addressMissing")}</p>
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
      {products.length > 0 ? (
        <section aria-labelledby="featured-title" className="container-page mt-16 sm:mt-24">
          <SectionHeading id="featured-title" eyebrow={t("nav.newArrivals")} title={t("home.featured")} description={t("home.featuredText")} link={{ label: t("home.viewAll"), href: "/products?sort=newest" }} />
          <ProductGrid products={products} />
        </section>
      ) : latest.error != null ? (
        <div className="container-page mt-16"><ApiErrorState error={latest.error} onRetry={latest.reload} /></div>
      ) : (
        <div className="container-page mt-16"><EmptyState icon={<PackageSearch aria-hidden />} title={t("home.emptyTitle")} description={t("home.emptyText")} /></div>
      )}
      <CategoryProductSections categories={cats.categories} shown={products} total={latest.result?.total ?? products.length} />
      <WholesaleCollection />
      <div className="mt-16 sm:mt-24"><PickupSection /></div>
    </>
  );
}

/** At most this many category blocks on the home page: more is a catalog page, not a home page. */
const MAX_CATEGORY_RAILS = 3;

/**
 * One block per category, each loaded from the API for that category (newest first). A product already shown in "latest products" is never repeated,
 * and a category with nothing new to show renders nothing. When the whole catalog already fits in the "latest" grid there is no block at all.
 */
function CategoryProductSections({ categories, shown, total }: { categories: Category[]; shown: Product[]; total: number }) {
  if (total <= shown.length) return null;
  const shownIds = new Set(shown.map((p) => p.id));
  return (
    <>
      {categories.slice(0, MAX_CATEGORY_RAILS).map((category) => <CategoryRail key={category.slug} category={category} shownIds={shownIds} />)}
    </>
  );
}

function CategoryRail({ category, shownIds }: { category: Category; shownIds: Set<string> }) {
  const t = useT();
  const page = useCatalogPage({ category: category.slug, sort: "newest", pageSize: 4 + shownIds.size });
  const items = (page.result?.products ?? []).filter((p) => !shownIds.has(p.id)).slice(0, 4);
  if (!items.length) return null;
  return (
    <section aria-labelledby={`cat-${category.slug}`} className="container-page mt-16 sm:mt-24">
      <SectionHeading id={`cat-${category.slug}`} title={category.name} description={category.description || undefined} link={{ label: t("home.viewAll"), href: `/products?category=${category.slug}` }} />
      <ProductGrid products={items} />
    </section>
  );
}

export { Store };
