import { ArrowRight, PackageSearch, Store, Tags, Truck, Wallet } from "lucide-react";
import Image from "@/components/ui/smart-image";
import { ButtonLink } from "@/components/ui/button";
import { Link } from "@/components/navigation/link";
import { useT } from "@/i18n/provider";
import { useCatalogPage } from "@/lib/api/catalog-hooks";
import { hasPhoto } from "@/components/ui/product-image";
import { homeCategoryQuery } from "@/lib/catalog-query";
import { usePaymentCapabilities } from "@/lib/api/payment-capabilities";
import type { Category, Product } from "@/lib/catalog-types";
import { cn } from "@/lib/cn";
import { byPaymentTiming } from "@/lib/payments/methods";
import { hasOwnPicture } from "./category-grid";
import { EditorialPhoto } from "./editorial-photo";
import type { EDITORIAL } from "./editorial";
import { Reveal } from "./reveal";

/** Wall colours for a department without any photograph: its name is the sign. */
const SIGNS = ["bg-brand-700 text-white", "bg-ochre-100 text-ink", "bg-accent-600 text-white", "bg-sand-200 text-ink"];

/**
 * Shop by category: each category behind the depot's arched door (the brand mark's shape), small enough that a row of them is a navigation bar rather than a
 * gallery, then an arch for the whole catalog. The picture is the store's own category picture, else the newest photograph among its products already
 * received for this page, else (only then) one request for that category — the same request its home collection makes. A rail that scrolls when the
 * categories do not fit.
 */
export function CategoryNav({ categories, products, total }: { categories: Category[]; products: Product[]; total: number }) {
  const t = useT();
  if (categories.length < 2) return null;
  return (
    <section id="categories" aria-labelledby="departments-title" className="container-page mt-10 scroll-mt-32 sm:mt-14">
      <h2 id="departments-title" className="text-h2 mb-5">{t("home.categories")}</h2>
      <ul className="no-scrollbar -mx-4 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 sm:mx-0 sm:scroll-px-0 sm:gap-5 sm:px-0">
        {categories.map((c, i) => <Arch key={c.slug} category={c} index={i} known={products.find((p) => p.categorySlug === c.slug && hasPhoto(p.images[0]))?.images[0].src} />)}
        <li className="w-26 shrink-0 snap-start sm:w-32 lg:w-36">
          <Link href="/products" className="group block text-center">
            <span className="relative grid aspect-[4/5] place-items-center rounded-t-full rounded-b-card bg-brand-900 text-white">
              <ArrowRight aria-hidden className="size-7 transition-transform group-hover:translate-x-1" />
            </span>
            <span className="text-label mt-2.5 block font-semibold underline-offset-4 group-hover:underline">{t("home.allProducts")}</span>
            <span className="text-caption block text-ink-muted">{t("catalog.count", { count: total })}</span>
          </Link>
        </li>
      </ul>
    </section>
  );
}

function Arch({ category, index, known }: { category: Category; index: number; known?: string }) {
  const t = useT();
  const own = hasOwnPicture(category) ? category.image.src : known;
  return (
    <li className="w-26 shrink-0 snap-start sm:w-32 lg:w-36">
      <Link href={`/products?category=${category.slug}`} className="group block text-center">
        {own ? <ArchFrame src={own} index={index} name={category.name} /> : <ArchFromCategory slug={category.slug} index={index} name={category.name} />}
        <span className="text-label mt-2.5 block font-semibold leading-snug underline-offset-4 group-hover:underline">{category.name}</span>
        {category.productCount !== undefined && <span className="text-caption block text-ink-muted">{t("catalog.count", { count: category.productCount })}</span>}
      </Link>
    </li>
  );
}

function ArchFromCategory({ slug, index, name }: { slug: string; index: number; name: string }) {
  const page = useCatalogPage(homeCategoryQuery(slug));
  return <ArchFrame src={page.result?.products.map((p) => p.images[0]).find(hasPhoto)?.src} index={index} name={name} />;
}

function ArchFrame({ src, index, name }: { src?: string; index: number; name: string }) {
  return (
    <span className={cn("relative block aspect-[4/5] overflow-hidden rounded-t-full rounded-b-card", src ? "bg-sand-100" : SIGNS[index % SIGNS.length])}>
      {src
        ? <Image src={src} alt="" fill sizes="144px" className="object-cover transition-transform duration-700 group-hover:scale-[1.05]" />
        : <span aria-hidden className="font-display absolute inset-0 grid place-items-center text-4xl">{[...name.trim()][0]?.toLocaleUpperCase()}</span>}
    </span>
  );
}

/**
 * What a shopper can count on, in one quiet line under the departments: how they may pay, how the order reaches them, tracking, quantity prices. Each item
 * is said only while the store offers it (payment methods and delivery come from the API); nothing about what is NOT available.
 */
export function ServiceStrip() {
  const t = useT();
  const { deliveryOpen, pickupOpen, methods } = usePaymentCapabilities();
  const timings = byPaymentTiming(methods ?? []).map((g) => g.timing);
  const items = [
    timings.length ? { icon: Wallet, title: t(timings.length > 1 ? "home.points.payBoth" : timings[0] === "online" ? "home.points.payOnline" : "home.points.payLater"), href: "/info/how-it-works" } : null,
    deliveryOpen === true ? { icon: Truck, title: t("home.points.delivery"), href: "/info/delivery" } : pickupOpen === true ? { icon: Store, title: t("home.points.pickup"), href: "/info/how-it-works" } : null,
    { icon: PackageSearch, title: t("home.points.track"), href: "/reservations" },
    { icon: Tags, title: t("home.points.wholesale"), href: "/products?wholesale=1" },
  ].filter((x) => x !== null);
  return (
    <section aria-label={t("home.points.label")} className="container-page mt-12 sm:mt-16">
      <ul className={cn("grid grid-cols-2 border-y border-line-strong", items.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3")}>
        {items.map(({ icon: Icon, title, href }, i) => (
          <li key={title} className={cn("border-line", i % 2 === 1 && "border-l", i > 1 && "border-t lg:border-t-0", i > 0 && "lg:border-l")}>
            <Link href={href} className="group flex h-full items-center gap-3 px-3 py-4 sm:px-5 sm:py-5">
              <Icon aria-hidden className="size-5 shrink-0 text-brand-700" />
              <span className="text-label font-semibold leading-snug underline-offset-4 group-hover:underline">{title}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

const ROOMS: { name: keyof typeof EDITORIAL; key: "living" | "kitchen" | "electronics" | "essentials" | "tools" | "textiles"; className: string }[] = [
  { name: "kitchen", key: "kitchen", className: "col-span-2 row-span-2 lg:col-span-2 lg:row-span-2" },
  { name: "electronics", key: "electronics", className: "lg:row-span-2" },
  { name: "essentials", key: "essentials", className: "" },
  { name: "paint", key: "tools", className: "" },
  { name: "textiles", key: "textiles", className: "lg:col-span-4" },
];

/**
 * "One depot, every department": what kinds of goods the store carries, as an editorial wall of photographs. The pictures illustrate KINDS of goods (they are
 * captioned, never priced, never linked to a product), so they never pass for a product on sale. One action: the whole catalog.
 */
export function Departments() {
  const t = useT();
  return (
    <section aria-labelledby="rooms-title" className="mt-20 sm:mt-28">
      <Reveal className="container-page grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-14">
        <div className="lg:sticky lg:top-36 lg:self-start lg:pt-4">
          <p className="text-kicker text-accent-700">{t("home.rooms.kicker")}</p>
          <h2 id="rooms-title" className="text-h1 mt-3 text-balance">{t("home.rooms.title")}</h2>
          <p className="text-body mt-4 max-w-sm text-ink-soft">{t("home.rooms.text")}</p>
          <ul className="text-label mt-6 grid grid-cols-2 gap-x-6 border-t border-line-strong font-medium">
            {ROOMS.map((r) => <li key={r.key} className="border-b border-line py-2.5">{t(`home.rooms.items.${r.key}`)}</li>)}
            <li className="border-b border-line py-2.5">{t("home.rooms.items.living")}</li>
          </ul>
          <ButtonLink href="/products" size="lg" className="mt-7">{t("home.rooms.cta")}<ArrowRight aria-hidden className="size-4" /></ButtonLink>
        </div>
        <div aria-hidden className="grid auto-rows-[9rem] grid-cols-2 gap-2 sm:auto-rows-[12rem] sm:gap-3 lg:grid-cols-4 lg:auto-rows-[11rem] xl:auto-rows-[13rem]">
          {ROOMS.map((r) => (
            <div key={r.key} className={cn("relative overflow-hidden rounded-card bg-sand-100", r.className)}>
              <EditorialPhoto name={r.name} sizes="(min-width:1024px) 30vw, 50vw" />
              <span className="absolute inset-x-0 bottom-0 h-1/3 bg-linear-to-t from-ink/55 to-transparent" />
              <span className="text-kicker absolute bottom-3 left-3 text-white">{t(`home.rooms.items.${r.key}`)}</span>
            </div>
          ))}
        </div>
      </Reveal>
    </section>
  );
}
